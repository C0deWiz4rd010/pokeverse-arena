import type { Trait } from '../../../core/api/trait-index';

/**
 * Hand-picked species most players know, as default-form slugs. Changing this list changes the
 * puzzles of every day that has not been started yet.
 */
export const FAMOUS_NAMES: readonly string[] = `
bulbasaur ivysaur venusaur charmander charmeleon charizard squirtle wartortle blastoise caterpie butterfree weedle beedrill pidgey pidgeot rattata ekans arbok pikachu raichu sandshrew clefairy clefable vulpix ninetales jigglypuff wigglytuff zubat golbat oddish vileplume paras diglett dugtrio meowth persian psyduck golduck mankey primeape growlithe arcanine poliwag poliwhirl abra kadabra alakazam machop machamp bellsprout tentacool tentacruel geodude golem ponyta rapidash slowpoke slowbro magnemite doduo seel grimer muk shellder cloyster gastly haunter gengar onix drowzee hypno krabby kingler voltorb electrode exeggcute exeggutor cubone marowak hitmonlee hitmonchan lickitung koffing weezing rhyhorn rhydon chansey tangela kangaskhan horsea goldeen staryu starmie mr-mime scyther jynx electabuzz magmar pinsir tauros magikarp gyarados lapras ditto eevee vaporeon jolteon flareon porygon omanyte kabuto aerodactyl snorlax articuno zapdos moltres dratini dragonair dragonite mewtwo mew chikorita cyndaquil typhlosion totodile feraligatr sentret hoothoot crobat pichu togepi togetic mareep ampharos marill sudowoodo politoed hoppip wooper quagsire espeon umbreon murkrow slowking misdreavus unown wobbuffet pineco steelix snubbull scizor shuckle heracross sneasel teddiursa ursaring swinub delibird skarmory houndoom kingdra phanpy smeargle miltank blissey raikou entei suicune larvitar tyranitar lugia ho-oh celebi treecko sceptile torchic blaziken mudkip swampert poochyena zigzagoon wurmple lotad ludicolo seedot taillow wingull pelipper ralts gardevoir shroomish slakoth slaking nincada whismur makuhita azurill skitty sableye mawile aron aggron meditite manectric plusle minun roselia gulpin sharpedo wailmer wailord numel torkoal spoink spinda trapinch flygon cacnea swablu altaria zangoose seviper lunatone solrock barboach corphish feebas milotic castform kecleon shuppet banette duskull tropius chimecho absol snorunt glalie spheal relicanth luvdisc bagon salamence beldum metagross regirock regice registeel latias latios kyogre groudon rayquaza jirachi deoxys-normal turtwig torterra chimchar infernape piplup empoleon starly staraptor bidoof shinx luxray budew cranidos burmy combee pachirisu buizel cherubi shellos drifloon buneary glameow chingling stunky bronzor bonsly munchlax riolu lucario hippowdon skorupi toxicroak carnivine finneon snover weavile magnezone rhyperior electivire magmortar togekiss yanmega leafeon glaceon gliscor mamoswine gallade dusknoir froslass rotom dialga palkia giratina-altered cresselia darkrai shaymin-land arceus snivy tepig oshawott lillipup purrloin pidove blitzle roggenrola woobat drilbur excadrill audino timburr sandile krookodile darumaka zorua zoroark minccino gothita solosis ducklett vanillite emolga joltik ferrothorn klink litwick chandelure axew haxorus cubchoo mienfoo golett pawniard bisharp rufflet deino hydreigon larvesta volcarona reshiram zekrom kyurem keldeo-ordinary genesect chespin fennekin delphox froakie greninja bunnelby fletchling talonflame scatterbug litleo flabebe skiddo pancham furfrou espurr honedge aegislash-shield swirlix inkay helioptile tyrunt amaura sylveon hawlucha dedenne goomy goodra klefki phantump pumpkaboo-average noibat xerneas yveltal zygarde-50 diancie rowlet litten incineroar popplio primarina pikipek yungoos grubbin vikavolt crabrawler cutiefly rockruff lycanroc-midday wishiwashi-solo mimikyu-disguised jangmo-o cosmog solgaleo lunala necrozma grookey scorbunny cinderace sobble inteleon wooloo yamper rookidee corviknight toxel toxtricity-amped sinistea hatenna impidimp alcremie dreepy dragapult zacian zamazenta eternatus sprigatito fuecoco quaxly lechonk pawmi fidough smoliv charcadet tinkaton gholdengo koraidon miraidon
`
  .trim()
  .split(/\s+/);

export const FAMOUS: ReadonlySet<string> = new Set(FAMOUS_NAMES);

/** Highest Dex number of a page's pool, by the UTC weekday of its day: Mon–Tue, Wed–Fri, weekend. */
export function poolMaxId(day: string): number {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  if (weekday === 1 || weekday === 2) return 386;
  return weekday >= 3 && weekday <= 5 ? 721 : 1025;
}

/** The famous species of that day's pool, in Dex order. */
export function famousPool(traits: readonly Trait[], day: string): Trait[] {
  const max = poolMaxId(day);
  return traits.filter((mon) => mon.id <= max && FAMOUS.has(mon.name));
}
