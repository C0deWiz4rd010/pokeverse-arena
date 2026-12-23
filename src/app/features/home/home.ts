import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IconComponent } from '../../core/ui/icon/icon';
import { ProfileService } from '../profile/profile.service';
import { DailyService } from '../battle/daily.service';
import { dailyFusionPair } from '../../game/fusion/fusion';
import { SeededRng, dailySeed } from '../../core/utils/rng';
import { NATIONAL_DEX_MAX, spriteUrl } from '../../core/utils/dex';
import { HOME_PAGES } from '../../core/pages/page-details';
import { GAUNTLET_UNLOCK_BADGES } from '../../game/arena/elite-four';
import type { IconName } from '../../core/ui/icon/icons.data';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { HeavyAssetPolicy } from '../../core/update/heavy-assets';
import { WhatsNewCardComponent } from '../whats-new/whats-new-card';

interface FeatureCard {
  path: string;
  icon: IconName;
  title: string;
  text: string;
  accent: string;
}

interface StatChip {
  icon: IconName;
  label: string;
  value: string;
}

const REDUCED_MOTION =
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

@Component({
  selector: 'pv-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, RouterLink, IconComponent, WhatsNewCardComponent],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class HomeComponent implements OnDestroy {
  private readonly profile = inject(ProfileService);
  protected readonly daily = inject(DailyService);
  private readonly router = inject(Router);
  private readonly heavyAssets = inject(HeavyAssetPolicy);

  /** Today's seeded Fusion Lab pair — same for every trainer. */
  protected readonly special = dailyFusionPair(dailySeed('fusion'));

  /** Daily "Who's that Pokémon?" silhouette — first tap reveals, second opens. */
  protected readonly who = new SeededRng(dailySeed('whos-that')).int(1, NATIONAL_DEX_MAX);
  protected readonly whoRevealed = signal(false);

  /** Two seeded faces to tease the Stat Showdown duel (cosmetic only). */
  private readonly showdownRng = new SeededRng(dailySeed('showdown'));
  protected readonly showdownA = this.showdownRng.int(1, NATIONAL_DEX_MAX);
  protected readonly showdownB = this.showdownRng.int(1, NATIONAL_DEX_MAX);

  protected onWho(): void {
    if (!this.whoRevealed()) this.whoRevealed.set(true);
    else void this.router.navigate(['/pokemon', this.who]);
  }

  protected sprite(id: number): string {
    return spriteUrl(id);
  }

  private readonly heroCanvas = viewChild<ElementRef<HTMLCanvasElement>>('hero');
  protected readonly heroReady = signal(false);
  private dispose: (() => void) | null = null;
  private destroyed = false;

  /** Feature cards, derived from the shared page registry. */
  protected readonly features: FeatureCard[] = HOME_PAGES.map((p) => ({
    path: p.path,
    icon: p.icon,
    title: p.home.title,
    text: p.home.text,
    accent: p.home.accent,
  }));

  /** A progress-aware "what next?" suggestion for the hero CTA row. */
  protected readonly nextStep = computed<{ label: string; path: string; icon: IconName }>(() => {
    const s = this.profile.state();
    // The Gauntlet opens at 8 badges — suggest it from then on, not only after all 18.
    if (!s.arenaChampion && s.badges >= GAUNTLET_UNLOCK_BADGES)
      return { label: 'Face the Champion Gauntlet', path: '/arena', icon: 'crown' };
    if (s.badges < s.totalBadges)
      return { label: 'Earn your next gym badge', path: '/arena', icon: 'castle' };
    if (s.spireClears < 1)
      return { label: 'Conquer the Ascension Spire', path: '/spire', icon: 'mountain' };
    if (s.tournamentWins < 1)
      return { label: 'Win your first cup', path: '/tournaments', icon: 'trophy' };
    if (s.fusionsRegistered < 1)
      return { label: 'Splice your first fusion', path: '/fusion', icon: 'dna' };
    if (this.profile.unlocked() < this.profile.totalAchievements)
      return { label: 'Chase your next achievement', path: '/profile', icon: 'star' };
    return { label: 'Fill your living dex', path: '/world', icon: 'map' };
  });

  /** A compact "trainer dashboard" of live progress drawn from every system. */
  protected readonly stats = computed<StatChip[]>(() => {
    const s = this.profile.state();
    return [
      { icon: 'shield', label: 'Badges', value: `${s.badges}/${s.totalBadges}` },
      { icon: 'flame', label: 'Daily streak', value: `${s.dailyStreak}` },
      { icon: 'trophy', label: 'Cups', value: `${s.tournamentWins}` },
      { icon: 'mountain', label: 'Best depth', value: `${s.bestDepth}` },
      { icon: 'star', label: 'Achievements', value: `${this.profile.unlocked()}` },
      { icon: 'gem', label: 'Coins', value: `${s.balance}` },
    ];
  });
  protected readonly rank = this.profile.rank;

  constructor() {
    this.profile.refresh();
    afterNextRender(() => {
      const canvas = this.heroCanvas()?.nativeElement;
      // The orb is display:none below lg — skip the WebGL scene entirely there.
      const desktop =
        typeof matchMedia === 'undefined' || matchMedia('(min-width: 1024px)').matches;
      // The 3D orb is decorative: the shared heavy-asset policy skips its ~500 kB chunk with
      // reduced motion, on Data Saver / 2G and on low-memory devices.
      if (!desktop || !this.heavyAssets.heavyFx() || !canvas) return;
      void this.initHero(canvas);
    });
  }

  /** Cursor-driven sheen + tilt on a feature card (skipped for reduced motion). */
  protected onCardMove(event: PointerEvent): void {
    if (REDUCED_MOTION) return;
    const el = event.currentTarget as HTMLElement;
    const r = el.getBoundingClientRect();
    const px = (event.clientX - r.left) / r.width;
    const py = (event.clientY - r.top) / r.height;
    el.style.setProperty('--mx', `${px * 100}%`);
    el.style.setProperty('--my', `${py * 100}%`);
    el.style.setProperty('--rx', `${(0.5 - py) * 8}deg`);
    el.style.setProperty('--ry', `${(px - 0.5) * 8}deg`);
  }

  protected onCardLeave(event: PointerEvent): void {
    const el = event.currentTarget as HTMLElement;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
  }

  private async initHero(canvas: HTMLCanvasElement): Promise<void> {
    try {
      const { createHeroScene } = await import('./hero-scene');
      // The user may have left Home while the chunk was loading — don't start a loop nobody stops.
      if (this.destroyed) return;
      this.dispose = createHeroScene(canvas);
      this.heroReady.set(true);
    } catch {
      this.heroReady.set(false);
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.dispose?.();
  }
}
