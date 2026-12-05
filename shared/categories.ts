// What's Hot categories: every kind of thing players can name, each sorted from Wikidata (a person by their
// occupation, anything else by its type), with Claude sorting what Wikidata can't. There are many more than a day
// needs: every night the nightly job asks 8 of them, rotating, so the section isn't the same thing every day
// (pickCategories). One table, so the sorting, the questions, Pulse's tags and Claude's instructions agree.
//
// An item belongs to one category. A person: of the categories their occupations fit, the one their description
// names first ("American actress and singer"). A description that names none of them means they're known for
// something else (a physicist who wrote books), so Claude sorts them instead. Without a description, their first
// occupation's (weak ones, like writer or model, only when no other fits). Anything else: its first listed type
// that has one. A category with a `parent` is also part of that broader one (a soccer player is also an athlete), and a day
// never asks two of the same family.

export interface Category {
  /** The question. */
  q: string;
  /** Short plural, for "#3 in movies". */
  noun: string;
  /** For a spike's question when Claude didn't give one: "What <kind> caused this spike?". */
  kind: string;
  /** Pulse's topic tag. */
  tag: string;
  /** About people: answers also match a unique last name. */
  people?: boolean;
  /** Also listed under this broader category. */
  parent?: string;
  /** For Claude, sorting articles Wikidata couldn't place. */
  about?: string;
  /** Wikidata occupations (people) or types (anything else) that put an item here. */
  occ?: string[];
  types?: string[];
  /**
   * Occupations that put a person here only when none of their others has a category: the ones often listed on
   * people known for something else (actors who write, athletes who present, politicians who model).
   */
  weak?: string[];
  /**
   * Words in a person's Wikidata description ("American actress and singer") that mean this category: when their
   * occupations fit several, the one named first in the description wins.
   */
  words?: RegExp;
  /** Most entries kept (default 4,500; the broad ones 8,000). */
  cap?: number;
  /** Retired: kept so older editions still read right, but nothing is sorted into it or asked from it. */
  retired?: boolean;
}

export const CATEGORIES: Record<string, Category> = {
  // ---------------------------------------------------------------- people
  actor: {
    q: 'Name an actor or actress in the news', noun: 'actors', kind: 'actor', tag: 'Film & TV', people: true, cap: 8000,
    about: 'a person known mainly as an actor or actress',
    words: /\b(actor|actress|actors|film star|movie star)\b/i,
    // actor, film actor, television actor, voice actor, stage actor, character actor, child actor
    occ: ['Q33999', 'Q10800557', 'Q10798782', 'Q2405480', 'Q2259451', 'Q948329', 'Q970153'],
  },
  comedian: {
    q: 'Name a comedian in the news', noun: 'comedians', kind: 'comedian', tag: 'Comedy', people: true,
    about: 'a person known mainly as a comedian or stand-up',
    words: /\b(comedian|comedienne|comic|humou?rist|stand-up|satirist|entertainer)\b/i,
    occ: ['Q245068', 'Q18545066'], // comedian, stand-up comedian
  },
  director: {
    q: 'Name a film or TV director in the news', noun: 'directors', kind: 'director', tag: 'Film & TV', people: true,
    about: 'a person known mainly as a film or TV director, filmmaker or showrunner',
    words: /\b(director|filmmaker|film-maker|showrunner|cinematographer|animator)\b/i,
    weak: ['Q2526255', 'Q3455803', 'Q2059704', 'Q1440873', 'Q1414443'], // film director, director, TV director, showrunner, filmmaker
  },
  host: {
    q: 'Name a TV host or journalist in the news', noun: 'TV hosts and journalists', kind: 'TV host', tag: 'Media', people: true,
    about: 'a person known mainly as a TV or radio host, presenter, news anchor, sports commentator or journalist',
    words: /\b(host|presenter|broadcaster|anchor|newsreader|journalist|commentator|pundit|sportscaster|reporter|correspondent|newscaster|(television|tv|radio|media) personality|talk show)\b/i,
    // television presenter, presenter, news presenter, radio personality, television personality, journalist, sports commentator
    weak: ['Q947873', 'Q13590141', 'Q270389', 'Q2722764', 'Q44508716', 'Q1930187', 'Q2986228'],
  },
  creator: {
    q: 'Name a YouTuber, streamer or influencer', noun: 'online creators', kind: 'online creator', tag: 'Internet', people: true,
    about: 'a person known mainly as a YouTuber, streamer, podcaster, influencer or other online creator',
    words: /\b(youtuber|streamer|livestreamer|influencer|podcaster|podcast|vlogger|blogger|tiktoker|content creator|(internet|social media|online) (personality|celebrity))\b/i,
    occ: ['Q17125263', 'Q50279140', 'Q2906862', 'Q15077007', 'Q2045208'], // YouTuber, Twitch streamer, influencer, podcaster, Internet celebrity
    weak: ['Q8246794'], // blogger
  },
  model: {
    q: 'Name a model, socialite or reality star', noun: 'models and reality stars', kind: 'celebrity', tag: 'Celebrity', people: true,
    about: 'a person known mainly as a model, fashion designer, socialite, beauty queen or reality TV star',
    words: /\b(model|supermodel|socialite|beauty queen|pageant|reality (television|tv)|fashion designer|designer)\b/i,
    occ: ['Q18581305', 'Q512314', 'Q27658988', 'Q3501317'], // beauty pageant contestant, socialite, reality television participant, fashion designer
    weak: ['Q4610556', 'Q3357567'], // model, fashion model
  },
  music: {
    q: 'Name a musician or band in the news', noun: 'music', kind: 'musician or band', tag: 'Music', people: true, cap: 8000,
    about: 'a person known mainly as a singer, rapper, musician, songwriter, DJ, producer or composer',
    words: /\b(singer|musician|songwriter|singer-songwriter|rapper|composer|dj|disc jockey|guitarist|drummer|bassist|pianist|violinist|cellist|saxophonist|trumpeter|keyboardist|vocalist|frontman|frontwoman|conductor|bandleader|(record|music|hip hop) producer|recording artist)\b/i,
    // singer, musician, singer-songwriter, composer, songwriter, guitarist, drummer, disc jockey, recording artist,
    // pianist, pop singer, rock musician, jazz musician, bandleader, conductor, film score composer, violinist, rapper
    occ: ['Q177220', 'Q639669', 'Q488205', 'Q36834', 'Q753110', 'Q855091', 'Q386854', 'Q130857', 'Q55960555',
      'Q486748', 'Q60723829', 'Q12374149', 'Q15981151', 'Q806349', 'Q158852', 'Q1415090', 'Q1259917', 'Q2252262'],
    weak: ['Q183945', 'Q822146'], // record producer, lyricist
  },
  band: {
    q: 'Name a band or music group', noun: 'bands', kind: 'band', tag: 'Music', parent: 'music',
    about: 'a band, music group or duo',
    // musical group, rock band, musical ensemble, musical duo, girl group, boy band
    types: ['Q215380', 'Q5741069', 'Q2088357', 'Q9212979', 'Q641066', 'Q216337'],
  },
  sport: {
    q: 'Name an athlete or coach in the news', noun: 'sports', kind: 'athlete', tag: 'Sports', people: true, cap: 8000,
    about: 'a person known mainly as an athlete, coach or sports manager in a sport not listed separately (tennis, golf, racing, cricket, hockey, ...)',
    words: /\b(athlete|player|golfer|cricketer|cyclist|swimmer|sprinter|runner|skier|skater|gymnast|jockey|racing driver|driver|tennis|coach|manager|sportsman|sportswoman|sportsperson|olympian|olympic|rugby|hockey|fencer|rower|chess|grandmaster|competitor|racer|bodybuilder)\b/i,
    // athlete, tennis player, cricketer, chess player, ice hockey player, head coach, futsal player, racing driver, racing automobile driver,
    // golfer, swimmer, volleyball player, coach, athletics competitor, fencer, rower, sprinter
    occ: ['Q2066131', 'Q10833314', 'Q12299841', 'Q10873124', 'Q11774891', 'Q3246315', 'Q18515558', 'Q378622', 'Q10349745',
      'Q11303721', 'Q10843402', 'Q15117302', 'Q41583', 'Q11513337', 'Q13381863', 'Q13382576', 'Q4009406'],
  },
  soccer: {
    q: 'Name a soccer player or manager', noun: 'soccer', kind: 'soccer player', tag: 'Soccer', people: true, parent: 'sport',
    about: 'a soccer (association football) player, coach or manager',
    words: /\b(footballer|soccer|association football|football (player|manager|coach|executive|pundit|administrator|referee|club owner))\b/i,
    occ: ['Q937857', 'Q628099'], // association football player, association football coach
  },
  football: {
    q: 'Name an American football player or coach', noun: 'American football', kind: 'football player', tag: 'Football', people: true, parent: 'sport',
    about: 'an American football player or coach (NFL or college)',
    words: /\b(american football|canadian football|college football|professional football|gridiron|quarterback|linebacker|running back|wide receiver|nfl)\b/i,
    occ: ['Q19204627', 'Q42331263'], // American football player, American football coach
  },
  basketball: {
    q: 'Name a basketball player or coach', noun: 'basketball', kind: 'basketball player', tag: 'Basketball', people: true, parent: 'sport',
    about: 'a basketball player or coach',
    words: /\b(basketball|nba|wnba)\b/i,
    occ: ['Q3665646', 'Q5137571'], // basketball player, basketball coach
  },
  baseball: {
    q: 'Name a baseball player or manager', noun: 'baseball', kind: 'baseball player', tag: 'Baseball', people: true, parent: 'sport',
    about: 'a baseball player or manager',
    words: /\b(baseball|pitcher|outfielder|infielder|shortstop|catcher|mlb)\b/i,
    occ: ['Q10871364'], // baseball player
  },
  fighter: {
    q: 'Name a boxer, UFC fighter or wrestler', noun: 'combat sports', kind: 'fighter', tag: 'Fighting', people: true, parent: 'sport',
    about: 'a boxer, mixed martial artist (UFC) or professional wrestler (WWE)',
    words: /\b(boxer|wrestler|wrestling|mixed martial|mma|kickboxer|fighter|ufc|boxing|martial artist|muay thai)\b/i,
    occ: ['Q11338576', 'Q11607585', 'Q13474373'], // boxer, mixed martial arts fighter, professional wrestler
  },
  pol: {
    q: 'Name a politician in the news', noun: 'politics', kind: 'politician', tag: 'Politics', people: true, cap: 8000,
    about: 'a person known mainly as a politician, head of state, judge, diplomat or government official',
    words: /\b(politician|president|vice president|prime minister|premier|senator|representative|congress(man|woman|person)?|governor|mayor|minister|secretary|statesman|stateswoman|stateperson|member of (parliament|the)|mp|chancellor|diplomat|ambassador|judge|justice|attorney general|solicitor general|prefect|political (adviser|advisor|aide|strategist|operative)|first lady|dictator|leader|official|civil servant|revolutionary|activist|lawyer|speaker)\b/i,
    occ: ['Q82955', 'Q193391', 'Q372436', 'Q30461', 'Q16533', 'Q132050'], // politician, diplomat, statesperson, president, judge, governor
  },
  royal: {
    q: 'Name a king, queen or royal', noun: 'royals', kind: 'royal', tag: 'Royals', people: true,
    about: 'a king, queen, prince, princess or other royal or noble, now or in history',
    words: /\b(king|queen|emperor|empress|prince|princess|monarch|duke|duchess|pharaoh|sultan|tsar|czar|shah|royal|consort|crown|heir|regent|noble|nobleman|noblewoman|aristocrat|earl|countess|baron|baroness|ruler|khan|archduke|archduchess|empire|dynasty|house of|peer)\b/i,
    occ: ['Q116', 'Q1097498'], // monarch, ruler
    weak: ['Q2478141'], // aristocrat
  },
  exec: {
    q: 'Name a business leader or investor in the news', noun: 'business', kind: 'business figure', tag: 'Business', people: true,
    about: 'a person known mainly as a business executive, founder, investor or billionaire',
    words: /\b(businessman|businesswoman|businessperson|business executive|entrepreneur|executive|ceo|investor|founder|co-founder|billionaire|banker|financier|industrialist|magnate|tycoon|venture capitalist|philanthropist|inventor|hedge fund|money manager)\b/i,
    // businessperson, entrepreneur, chief executive officer, banker, business executive, financier, music executive
    occ: ['Q43845', 'Q131524', 'Q484876', 'Q806798', 'Q2961975', 'Q1979607', 'Q3089940'],
    weak: ['Q557880', 'Q12362622', 'Q205375', 'Q1062083'], // investor, philanthropist, inventor, billionaire
  },
  author: {
    q: 'Name an author in the news', noun: 'authors', kind: 'author', tag: 'Books', people: true,
    about: 'a person known mainly as a novelist, poet, playwright or other writer',
    words: /\b(writer|novelist|author|poet|playwright|dramatist|essayist|screenwriter|columnist|memoirist|lyricist)\b/i,
    occ: ['Q6625963', 'Q49757', 'Q4853732', 'Q18844224', 'Q214917'], // novelist, poet, children's writer, science fiction writer, playwright
    weak: ['Q482980', 'Q36180'], // author, writer
  },

  // ---------------------------------------------------------------- works
  film: {
    q: 'Name a movie people are reading about', noun: 'movies', kind: 'movie', tag: 'Film', cap: 8000,
    about: 'a movie or film series',
    // film, feature film, animated film, television film, 3D film, short film, documentary film, film series
    types: ['Q11424', 'Q24869', 'Q202866', 'Q506240', 'Q229390', 'Q24862', 'Q93204', 'Q24856'],
  },
  tv: {
    q: 'Name a TV show people are reading about', noun: 'TV shows', kind: 'TV show', tag: 'TV',
    about: 'a TV series, show, miniseries or reality show (not anime)',
    // television series, miniseries, web series, television series episode, television series season, television program,
    // animated television series, animated series
    types: ['Q5398426', 'Q1259759', 'Q526877', 'Q21191270', 'Q3464665', 'Q15416', 'Q117467246', 'Q581714'],
  },
  anime: {
    q: 'Name an anime or manga', noun: 'anime and manga', kind: 'anime', tag: 'Anime',
    about: 'an anime series or film, or a manga',
    types: ['Q63952888', 'Q21198342', 'Q20650540', 'Q1107'], // anime television series, manga series, anime film, anime
  },
  game: {
    q: 'Name a video game', noun: 'video games', kind: 'video game', tag: 'Gaming',
    about: 'a video game or video game series',
    types: ['Q7889', 'Q7058673', 'Q112144412'], // video game, video game series, esports discipline
  },
  song: {
    q: 'Name a song people are reading about', noun: 'songs', kind: 'song', tag: 'Music',
    about: 'a song or single',
    types: ['Q134556', 'Q7366', 'Q105543609', 'Q207628'], // single, song, musical work/composition, composed musical work
  },
  album: {
    q: 'Name an album people are reading about', noun: 'albums', kind: 'album', tag: 'Music',
    about: 'an album or EP',
    types: ['Q482994', 'Q208569', 'Q169930', 'Q4176708'], // album, studio album, extended play, soundtrack album
  },
  book: {
    q: 'Name a book people are reading about', noun: 'books', kind: 'book', tag: 'Books',
    about: 'a book, novel, book series or comic series',
    // literary work, novel, novel series, written work, book, comic book series, non-fiction literary work
    types: ['Q7725634', 'Q8261', 'Q1667921', 'Q47461344', 'Q571', 'Q14406742', 'Q20540385'],
  },
  character: {
    q: 'Name a fictional character', noun: 'characters', kind: 'fictional character', tag: 'Characters',
    about: 'a fictional character (from film, TV, books, comics, games or anime)',
    // fictional character, fictional human, film character, television character, literary character, comics character,
    // animated character, video game character
    types: ['Q95074', 'Q15632617', 'Q15773347', 'Q15773317', 'Q3658341', 'Q1114461', 'Q15711870', 'Q1569167'],
  },

  // ---------------------------------------------------------------- companies, products, teams
  company: {
    q: 'Name a company or brand in the news', noun: 'companies', kind: 'company', tag: 'Business',
    about: 'a company, brand, airline, carmaker, studio or TV channel',
    // business, company, enterprise, public company, brand, trademark, video game developer, television channel, airline,
    // automobile manufacturer, film production company
    types: ['Q4830453', 'Q783794', 'Q6881511', 'Q891723', 'Q431289', 'Q167270', 'Q210167', 'Q2001305', 'Q46970', 'Q786820', 'Q1762059'],
  },
  app: {
    q: 'Name an app, website or social network', noun: 'apps and websites', kind: 'website', tag: 'Tech',
    about: 'an app, website, social network, online service or piece of software',
    // website, software, service on Internet, application software, online service, mobile app, social networking service
    types: ['Q35127', 'Q7397', 'Q1668024', 'Q166142', 'Q19967801', 'Q620615', 'Q3220391'],
  },
  car: {
    q: 'Name a car people are reading about', noun: 'cars', kind: 'car', tag: 'Cars',
    about: 'a car model',
    types: ['Q3231690', 'Q59773381'], // car model, car model series
  },
  team: {
    q: 'Name a sports team or club', noun: 'teams', kind: 'sports team', tag: 'Sports',
    about: 'a sports team, club or national team',
    // association football club, American football team, basketball team, college sports team, baseball team, ice hockey team,
    // national association football team, sports team, sports club
    types: ['Q476028', 'Q17156793', 'Q13393265', 'Q18558301', 'Q13027888', 'Q4498974', 'Q6979593', 'Q12973014', 'Q847017'],
  },

  // ---------------------------------------------------------------- the world
  country: {
    q: 'Name a country in the news', noun: 'countries', kind: 'country', tag: 'World',
    about: 'a country, now or in history',
    types: ['Q6256', 'Q3624078', 'Q112099', 'Q3024240'], // country, sovereign state, island country, historical country
  },
  city: {
    q: 'Name a city in the news', noun: 'cities', kind: 'city', tag: 'World',
    about: 'a city or town',
    // big city, city, city in the United States, largest city, metropolis, port city, national capital, county seat
    types: ['Q1549591', 'Q515', 'Q1093829', 'Q51929311', 'Q200250', 'Q2264924', 'Q108178728', 'Q62049'],
  },
  animal: {
    q: 'Name an animal people are reading about', noun: 'animals', kind: 'animal', tag: 'Nature',
    about: 'an animal, plant or other species, or a breed',
    types: ['Q16521', 'Q39367', 'Q43577', 'Q55983715'], // taxon, dog breed, cat breed, organisms known by a particular common name
  },

  // ---------------------------------------------------------------- retired (older editions)
  tech: { q: 'Name a company, app or game in the news', noun: 'tech', kind: 'company, app or game', tag: 'Tech', retired: true },
  biz: { q: 'Name a business leader or creator in the news', noun: 'business', kind: 'business leader or creator', tag: 'Business', people: true, retired: true },
};

/** Categories things are sorted into and asked from. */
export const ACTIVE_CATS = Object.keys(CATEGORIES).filter((k) => !CATEGORIES[k].retired);
/** The broader category a category's entries also belong to, if any. */
export const parentOf = (c: string) => CATEGORIES[c]?.parent;
/** A category's family: it and its children (or its parent and siblings); a day asks at most one of each. */
export const familyOf = (c: string) => CATEGORIES[c]?.parent ?? c;

/** Items that fit a category's types but aren't what its question means: human (a taxon, so an "animal"). */
export const NOT_LISTED = new Set(['Q5']);

/** Wikidata occupation → category (people; weak ones apart), and type → category (anything else). */
export const OCC_CAT: Record<string, string> = {};
/** Category → the words in a description that mean it. */
export const WORDS: Record<string, RegExp> = {};
export const WEAK_OCC_CAT: Record<string, string> = {};
export const TYPE_CAT: Record<string, string> = {};
for (const c of ACTIVE_CATS) {
  for (const o of CATEGORIES[c].occ ?? []) OCC_CAT[o] = c;
  for (const o of CATEGORIES[c].weak ?? []) WEAK_OCC_CAT[o] = c;
  for (const t of CATEGORIES[c].types ?? []) TYPE_CAT[t] = c;
  if (CATEGORIES[c].words) WORDS[c] = CATEGORIES[c].words!;
}

/** Of the categories a person's occupations fit, the one their description names first; undefined if it names none. */
export function byDescription(desc: string, cats: string[]): string | undefined {
  let best: string | undefined, at = Infinity;
  for (const c of cats) {
    const i = WORDS[c] ? desc.search(WORDS[c]) : -1;
    if (i >= 0 && i < at) { best = c; at = i; }
  }
  return best;
}

/** Days since a category was last asked, for one never asked (it goes first). */
const NEVER = 1e6;
/** Questions a What's Hot section asks a day. */
export const HOT_PER_DAY = 8;
/** A category needs this many entries that day to be asked (the tiers are shares of the list). */
export const MIN_LIST = 300;

/**
 * The day's What's Hot categories: HOT_PER_DAY of those with at least MIN_LIST entries, the ones asked longest ago
 * first (`lastAsked`: days since each was last asked; never = first of all), ties in an order shuffled by `seed`, at most
 * one per family. If that leaves too few, the family rule is dropped.
 */
export function pickCategories(sizes: Record<string, number>, lastAsked: Record<string, number>, shuffle: <T>(a: T[]) => T[]): string[] {
  const ready = shuffle(ACTIVE_CATS.filter((c) => (sizes[c] ?? 0) >= MIN_LIST))
    .sort((a, b) => (lastAsked[b] ?? NEVER) - (lastAsked[a] ?? NEVER));
  const out: string[] = [], families = new Set<string>();
  for (const c of ready) {
    if (out.length >= HOT_PER_DAY) break;
    if (families.has(familyOf(c))) continue;
    out.push(c);
    families.add(familyOf(c));
  }
  for (const c of ready) if (out.length < HOT_PER_DAY && !out.includes(c)) out.push(c);
  return out;
}
