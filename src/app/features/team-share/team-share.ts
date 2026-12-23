import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { SpeciesNamePipe, SpeciesNamesService } from '../../core/api/species-names';
import { TEAM_DATA_LOADER } from '../../core/api/team-data';
import { tr } from '../../core/i18n/i18n-params';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { titleCase } from '../../core/ui/format';
import { IconComponent } from '../../core/ui/icon/icon';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { copyText, downloadBlob, shareOrCopy } from '../../core/ui/share';
import { StateComponent } from '../../core/ui/state/state';
import { ToastService } from '../../core/ui/toast/toast.service';
import { spriteUrl } from '../../core/utils/dex';
import { encodeQr, qrPath } from '../../game/share/qr';
import { crestOf } from '../../game/team/crest';
import { writeShowdown } from '../../game/team/showdown-format';
import { encodeTeam } from '../../game/team/team-code';
import { noteSentence, type NoteKind } from '../../game/team/team-import';
import { lookUp, type TeamData } from '../../game/team/team-set';
import { TeamBuilderService } from '../team-builder/team-builder.service';
import { renderShareCard, type ShareCardData } from './share-card';
import { TeamCrestComponent, crestUrl } from './team-crest';
import { TeamImportBoxComponent } from './team-import-box';

/** Above this a code gets too fine to scan from a phone screen. */
const MAX_QR_VERSION = 20;
const FILE_NAME = 'pokeverse-team.png';

type Copied = 'link' | 'text';

/** The own team as a link, a QR code, a picture and Showdown text; the box below takes one in. */
@Component({
  selector: 'pv-team-share',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    TranslatePipe,
    SpeciesNamePipe,
    IconComponent,
    PageHeaderComponent,
    StateComponent,
    TeamCrestComponent,
    TeamImportBoxComponent,
  ],
  templateUrl: './team-share.html',
  styleUrl: './team-share.scss',
})
export class TeamShareComponent {
  private readonly store = inject(TeamBuilderService);
  private readonly loadData = inject(TEAM_DATA_LOADER);
  private readonly i18n = inject(I18nService);
  private readonly names = inject(SpeciesNamesService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly spriteUrl = spriteUrl;

  private readonly data = signal<TeamData | null>(null);
  protected readonly failed = signal(false);
  private readonly restored = signal(false);
  protected readonly ready = computed(() => this.restored() && this.data() !== null);

  private readonly sets = computed(() => {
    this.store.team();
    this.store.pending();
    return this.store.stored();
  });

  /** Members the data file knows; the others are named below the link. */
  protected readonly members = computed(() => {
    const data = this.data();
    if (!data) return [];
    return this.sets().flatMap((set) => {
      const known = lookUp(data, set.id);
      return known ? [{ ...set, name: known.slug, types: known.types }] : [];
    });
  });

  private readonly encoded = computed(() => {
    const data = this.data();
    return data ? encodeTeam(this.sets(), data) : { code: '', missing: [] };
  });
  protected readonly link = computed(() => {
    const { code } = this.encoded();
    return code ? new URL(`#/team/${code}`, document.baseURI).href : '';
  });
  protected readonly missing = computed(() =>
    this.encoded().missing.map(({ member, what, slug }) => {
      const set = this.sets()[member];
      const kind: NoteKind = `unknown-${what}`;
      const note = { kind, member: what === 'species' ? -1 : member, value: slug };
      const { key, params } = noteSentence(note, set?.nickname || `#${set?.id}`);
      return this.i18n.t(key, params);
    }),
  );

  private readonly qr = computed(() => encodeQr(this.link(), MAX_QR_VERSION));
  protected readonly qrView = computed(() => {
    const code = this.link() ? this.qr() : null;
    return code && { box: `0 0 ${code.size + 8} ${code.size + 8}`, path: qrPath(code) };
  });

  protected readonly showdown = computed(() => {
    const data = this.data();
    return data ? writeShowdown(this.sets(), data) : '';
  });

  private readonly title = computed(() => {
    const [a, b] = crestOf(this.members()).colours.map((type) => tr(titleCase(type)));
    return this.i18n.t('{0} and {1}', [a, b]);
  });

  /** Everything on the picture; a new value draws a new one. */
  private readonly card = computed<ShareCardData | null>(() => {
    const members = this.members();
    if (!members.length) return null;
    return {
      crest: crestUrl(members, 320),
      title: this.title(),
      subtitle: this.i18n.t('{0} Pokémon', [members.length]),
      members: members.map((m) => ({
        id: m.id,
        name: m.nickname || this.names.name(m.name),
        line: [
          this.i18n.t('Lv {0}', [m.level]),
          m.types.map((type) => this.i18n.t(titleCase(type))).join(' / '),
        ].join(' · '),
        types: m.types,
      })),
      qr: this.qr(),
      scanHint: this.i18n.t('Scan to get this team'),
    };
  });
  protected readonly picture = signal<{ file: File; url: string } | null>(null);
  protected readonly pictureFailed = signal(false);

  protected readonly canSharePicture = (() => {
    try {
      const probe = new File([''], FILE_NAME, { type: 'image/png' });
      return typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [probe] });
    } catch {
      return false;
    }
  })();

  protected readonly copied = signal<Copied | null>(null);
  private copiedTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    void this.load();
    void this.store.ready.then(() => this.restored.set(true));

    // Drawn ahead of time: the share sheet only opens straight from the click.
    let run = 0;
    effect(() => {
      const card = this.restored() ? this.card() : null;
      const own = ++run;
      this.pictureFailed.set(false);
      untracked(() => {
        this.setPicture(null);
        if (!card) return;
        void renderShareCard(card)
          .catch(() => null)
          .then((blob) => {
            if (own !== run) return;
            if (blob) this.setPicture(new File([blob], FILE_NAME, { type: 'image/png' }));
            else this.pictureFailed.set(true);
          });
      });
    });
    inject(DestroyRef).onDestroy(() => {
      run++;
      this.setPicture(null);
      clearTimeout(this.copiedTimer);
    });
  }

  protected async load(): Promise<void> {
    this.failed.set(false);
    try {
      this.data.set(await this.loadData());
    } catch {
      this.failed.set(true);
    }
  }

  private setPicture(file: File | null): void {
    const old = this.picture();
    if (old) URL.revokeObjectURL(old.url);
    this.picture.set(file && { file, url: URL.createObjectURL(file) });
  }

  protected async copy(what: Copied): Promise<void> {
    if (await copyText(what === 'link' ? this.link() : this.showdown())) {
      this.copied.set(what);
      clearTimeout(this.copiedTimer);
      this.copiedTimer = setTimeout(() => this.copied.set(null), 2000);
      return;
    }
    this.toast.show({
      title: 'Could not copy',
      text: 'The clipboard is blocked in this browser.',
      icon: 'triangle-alert',
      kind: 'error',
    });
  }

  /** So that a blocked clipboard still leaves "select, then copy". */
  protected selectAll(event: Event): void {
    (event.target as HTMLInputElement | HTMLTextAreaElement).select();
  }

  protected sharePicture(): void {
    const picture = this.picture();
    if (picture) void shareOrCopy({ files: [picture.file], title: this.i18n.t('Shared team') });
  }

  protected savePicture(): void {
    const picture = this.picture();
    if (picture) downloadBlob(picture.file, FILE_NAME);
  }

  protected openBuilder(): void {
    void this.router.navigate(['/team-builder']);
  }
}
