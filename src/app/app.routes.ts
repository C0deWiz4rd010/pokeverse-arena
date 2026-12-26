import { Routes } from '@angular/router';
import type { DuelComponent } from './features/duel/duel';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'PokéVerse Arena',
    loadComponent: () => import('./features/home/home').then((m) => m.HomeComponent),
  },
  {
    path: 'pokedex',
    data: { preload: true },
    title: 'Pokédex · PokéVerse Arena',
    loadComponent: () => import('./features/pokedex/pokedex').then((m) => m.PokedexComponent),
  },
  {
    path: 'showcase',
    title: 'Pokédex Showcase · PokéVerse Arena',
    loadComponent: () =>
      import('./features/pokedex/showcase/showcase').then((m) => m.ShowcaseComponent),
  },
  {
    path: 'pokemon/:id',
    data: { preload: true },
    title: 'Pokémon · PokéVerse Arena',
    loadComponent: () =>
      import('./features/pokemon-detail/pokemon-detail').then((m) => m.PokemonDetailComponent),
  },
  {
    path: 'type-lab',
    title: 'Type Lab · PokéVerse Arena',
    loadComponent: () => import('./features/type-lab/type-lab').then((m) => m.TypeLabComponent),
  },
  {
    path: 'damage-calc',
    title: 'Damage Calculator · PokéVerse Arena',
    loadComponent: () =>
      import('./features/damage-calc/damage-calc').then((m) => m.DamageCalcComponent),
  },
  {
    path: 'forms',
    title: 'Forms Lab · PokéVerse Arena',
    loadComponent: () => import('./features/forms/forms').then((m) => m.FormsLabComponent),
  },
  {
    path: 'team',
    title: 'Share team · PokéVerse Arena',
    loadComponent: () =>
      import('./features/team-share/team-share').then((m) => m.TeamShareComponent),
  },
  {
    path: 'team/:code',
    title: 'Shared team · PokéVerse Arena',
    loadComponent: () =>
      import('./features/team-share/team-preview-page').then((m) => m.TeamPreviewPageComponent),
  },
  {
    path: 'duel',
    title: 'Duel · PokéVerse Arena',
    loadComponent: () => import('./features/duel/duel').then((m) => m.DuelComponent),
    canDeactivate: [(duel: DuelComponent) => duel.canLeave()],
  },
  {
    path: 'team-builder',
    title: 'Team Builder · PokéVerse Arena',
    loadComponent: () =>
      import('./features/team-builder/team-builder').then((m) => m.TeamBuilderComponent),
  },
  {
    path: 'battle',
    data: { preload: true },
    title: 'Battle · PokéVerse Arena',
    loadComponent: () => import('./features/battle/battle').then((m) => m.BattleComponent),
  },
  {
    path: 'arena',
    title: 'Arena · PokéVerse Arena',
    loadComponent: () => import('./features/arena/arena').then((m) => m.ArenaComponent),
  },
  {
    path: 'tournaments',
    title: 'Tournaments · PokéVerse Arena',
    loadComponent: () =>
      import('./features/tournaments/tournaments').then((m) => m.TournamentsComponent),
  },
  {
    path: 'spire',
    title: 'Ascension Spire · PokéVerse Arena',
    loadComponent: () => import('./features/spire/spire').then((m) => m.SpireComponent),
  },
  {
    path: 'world',
    title: 'World Explorer · PokéVerse Arena',
    loadComponent: () => import('./features/world/world').then((m) => m.WorldComponent),
  },
  {
    path: 'odyssey',
    title: 'Odyssey · PokéVerse Arena',
    loadComponent: () => import('./features/odyssey/odyssey').then((m) => m.OdysseyComponent),
  },
  {
    path: 'fusion',
    title: 'Fusion Lab · PokéVerse Arena',
    loadComponent: () => import('./features/fusion/fusion').then((m) => m.FusionComponent),
  },
  {
    path: 'contest',
    title: 'Contest Hall · PokéVerse Arena',
    loadComponent: () => import('./features/contest/contest').then((m) => m.ContestComponent),
  },
  {
    path: 'showdown',
    title: 'Stat Showdown · PokéVerse Arena',
    loadComponent: () => import('./features/showdown/showdown').then((m) => m.ShowdownComponent),
  },
  {
    path: 'profile',
    title: 'Trainer Profile · PokéVerse Arena',
    loadComponent: () => import('./features/profile/profile').then((m) => m.ProfileComponent),
  },
  {
    path: 'settings',
    title: 'Settings · PokéVerse Arena',
    loadComponent: () => import('./features/settings/settings').then((m) => m.SettingsComponent),
  },
  {
    path: 'diary',
    title: 'Battle Diary · PokéVerse Arena',
    loadComponent: () => import('./features/diary/diary').then((m) => m.DiaryComponent),
  },
  {
    path: 'shop',
    title: 'Coin Shop · PokéVerse Arena',
    loadComponent: () => import('./features/shop/shop').then((m) => m.ShopComponent),
  },
  {
    path: 'adventure',
    title: 'Adventure · PokéVerse Arena',
    loadComponent: () => import('./features/rpg/rpg').then((m) => m.RpgComponent),
  },
  {
    path: 'play',
    title: 'Play · PokéVerse Arena',
    loadComponent: () => import('./features/play/play').then((m) => m.PlayComponent),
  },
  {
    path: 'daybook',
    title: 'Daybook · PokéVerse Arena',
    loadComponent: () => import('./features/daybook/daybook').then((m) => m.DaybookComponent),
  },
  {
    path: 'safari',
    title: 'Safari Expedition · PokéVerse Arena',
    loadComponent: () => import('./features/safari/safari').then((m) => m.SafariComponent),
  },
  {
    // Not in any menu yet: it becomes public with step D-7 of docs/rift-contract.md.
    path: 'rift',
    data: { unlisted: true },
    title: 'Rift Hunter · PokéVerse Arena',
    loadComponent: () => import('./features/rift/rift').then((m) => m.RiftComponent),
  },
  {
    path: 'poker',
    title: 'Dex Poker · PokéVerse Arena',
    loadComponent: () => import('./features/poker/poker').then((m) => m.PokerComponent),
  },
  {
    // Not in any menu yet: it becomes public with step E4-3b of docs/hatchery-contract.md.
    path: 'hatchery',
    data: { unlisted: true },
    title: 'Hatchery · PokéVerse Arena',
    loadComponent: () => import('./features/hatchery/hatchery').then((m) => m.HatcheryComponent),
  },
  {
    // Unknown URLs get a real "not found" page (the address stays as typed) instead of
    // silently landing on Home.
    path: '**',
    title: 'Page not found · PokéVerse Arena',
    loadComponent: () => import('./core/ui/not-found/not-found').then((m) => m.NotFoundComponent),
  },
];
