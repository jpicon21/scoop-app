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
  /** The question: short, plain and the same shape for every category ("What ___ was trending yesterday?", with "/" for "or"). */
  q: string;
  /** What counts as an answer: the category's definition. Shown under the question only where `fuzzy`. */
  help?: string;
  /** The question alone doesn't say what counts ("the song, not who sings it"): `help` shows under it in play. */
  fuzzy?: boolean;
  /** Earlier wordings of the question, so reviews of old runs still find their category. */
  was?: string[];
  /** Short plural, for "#3 in movies". */
  noun: string;
  /** What one answer is, in a word or two ("athlete"): for Claude's nickname requests. */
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
  /**
   * Seasonal: asked only from `from` to `to` (month-day, inclusive), then every `every` days (default 2), ahead of the
   * rotation. Its entries keep their own category too: an item joins it when one of its Wikidata types, genres or main
   * subjects is in `tags` (people never do: a horror director isn't a horror movie).
   */
  season?: { from: string; to: string; every?: number; tags: string[] };
  /**
   * In the news: ranked by how many news articles named each answer yesterday (GDELT, scripts/news.ts), not by
   * Wikipedia reads. Answers are the day's items in the `of` categories (with their sub-categories) that the news
   * named.
   */
  news?: { of: string[] };
  /**
   * Answers that don't come from Wikipedia: 'twitch', the channels live on Twitch through the day (worker/twitch.ts,
   * scripts/twitch.ts), ranked by hours watched. Nothing is sorted into it.
   */
  source?: 'twitch';
  /** A day that asks this doesn't also ask these: the same answers, ranked another way. */
  blocks?: string[];
}

export const CATEGORIES: Record<string, Category> = {
  // ---------------------------------------------------------------- people
  actor: {
    q: 'What actor/actress was trending yesterday?', noun: 'actors', kind: 'actor', tag: 'Film & TV', people: true, cap: 8000,
    help: 'Film, TV or stage: anyone known mainly for acting.', was: ['Name an actor or actress', 'Name an actor or actress in the news'],
    about: 'a person known mainly as an actor or actress',
    words: /\b(actor|actress|actors|film star|movie star)\b/i,
    // actor, film actor, television actor, voice actor, stage actor, character actor, child actor
    occ: ['Q33999', 'Q10800557', 'Q10798782', 'Q2405480', 'Q2259451', 'Q948329', 'Q970153'],
  },
  comedian: {
    q: 'What comedian was trending yesterday?', noun: 'comedians', kind: 'comedian', tag: 'Comedy', people: true,
    help: 'Stand-ups, sketch and sitcom comedians.', was: ['Name a comedian', 'Name a comedian in the news'],
    about: 'a person known mainly as a comedian or stand-up',
    words: /\b(comedian|comedienne|comic|humou?rist|stand-up|satirist|entertainer)\b/i,
    occ: ['Q245068', 'Q18545066'], // comedian, stand-up comedian
  },
  director: {
    q: 'What film/TV director was trending yesterday?', noun: 'directors', kind: 'director', tag: 'Film & TV', people: true,
    fuzzy: true, help: 'Directors, filmmakers and showrunners (not actors).', was: ['Name a film or TV director', 'Name a film or TV director in the news'],
    about: 'a person known mainly as a film or TV director, filmmaker or showrunner',
    words: /\b(director|filmmaker|film-maker|showrunner|cinematographer|animator)\b/i,
    weak: ['Q2526255', 'Q3455803', 'Q2059704', 'Q1440873', 'Q1414443'], // film director, director, TV director, showrunner, filmmaker
  },
  host: {
    q: 'What TV host/journalist was trending yesterday?', noun: 'TV hosts and journalists', kind: 'TV host', tag: 'Media', people: true,
    fuzzy: true, help: 'Talk show, game show and radio hosts, news anchors, reporters, sports commentators.', was: ['Name a TV host or journalist', 'Name a TV host or journalist in the news'],
    about: 'a person known mainly as a TV or radio host, presenter, news anchor, sports commentator or journalist',
    words: /\b(host|presenter|broadcaster|anchor|newsreader|journalist|commentator|pundit|sportscaster|reporter|correspondent|newscaster|(television|tv|radio|media) personality|talk show)\b/i,
    // television presenter, presenter, news presenter, radio personality, television personality, journalist, sports commentator
    weak: ['Q947873', 'Q13590141', 'Q270389', 'Q2722764', 'Q44508716', 'Q1930187', 'Q2986228'],
  },
  creator: {
    q: 'What YouTuber/streamer/influencer was trending yesterday?', noun: 'online creators', kind: 'online creator', tag: 'Internet', people: true,
    fuzzy: true, help: 'Anyone famous mainly online: YouTube, Twitch, TikTok, Instagram, podcasts.', was: ['Name a YouTuber, streamer or influencer'],
    about: 'a person known mainly as a YouTuber, streamer, podcaster, influencer or other online creator',
    words: /\b(youtuber|vtuber|streamer|livestreamer|influencer|podcaster|podcast|vlogger|blogger|tiktoker|instagrammer|viner|let's player|speedrunner|mukbang\w*|(content|digital|video|online|web) creator|web video producer|(internet|social media|online|youtube|tiktok|instagram|twitch|web) (personality|celebrity|star|sensation|comedian|video producer))\b/i,
    occ: [
      'Q17125263', 'Q50279140', 'Q2906862', 'Q15077007', 'Q2045208', // YouTuber, Twitch streamer, influencer, podcaster, Internet celebrity
      'Q4110598', 'Q94791573', 'Q57414145', 'Q109459317', 'Q55155641', // vlogger, TikToker, online streamer, content creator, VTuber
      'Q111263847', 'Q120122399', 'Q23680154', 'Q110990999', 'Q45217546', // digital creator, Minecraft YouTuber, beauty YouTuber, Instagrammer, Instagram blogger
      'Q119583369', 'Q41685600', 'Q55611490', 'Q118371929', // Kick streamer, Viner, fashion influencer, web video producer
    ],
    weak: ['Q8246794'], // blogger
  },
  model: {
    q: 'What model/reality TV star was trending yesterday?', noun: 'models and reality stars', kind: 'celebrity', tag: 'Celebrity', people: true,
    fuzzy: true, help: 'Models, reality show stars, socialites, beauty queens, fashion designers.', was: ['Name a model or reality TV star', 'Name a model, socialite or reality star'],
    about: 'a person known mainly as a model, fashion designer, socialite, beauty queen or reality TV star',
    words: /\b(model|supermodel|socialite|beauty queen|pageant|reality (television|tv)|fashion designer|designer)\b/i,
    occ: ['Q18581305', 'Q512314', 'Q27658988', 'Q3501317'], // beauty pageant contestant, socialite, reality television participant, fashion designer
    weak: ['Q4610556', 'Q3357567'], // model, fashion model
  },
  music: {
    q: 'What singer/rapper/band was trending yesterday?', noun: 'music', kind: 'musician or band', tag: 'Music', people: true, cap: 8000,
    fuzzy: true, help: 'Any musician or music group, any genre, new or old.', was: ['Name a singer, rapper or band', 'Name a musician or band in the news'],
    about: 'a person known mainly as a singer, rapper, musician, songwriter, DJ, producer or composer',
    words: /\b(singer|musician|songwriter|singer-songwriter|rapper|composer|dj|disc jockey|guitarist|drummer|bassist|pianist|violinist|cellist|saxophonist|trumpeter|keyboardist|vocalist|frontman|frontwoman|conductor|bandleader|(record|music|hip hop) producer|recording artist)\b/i,
    // singer, musician, singer-songwriter, composer, songwriter, guitarist, drummer, disc jockey, recording artist,
    // pianist, pop singer, rock musician, jazz musician, bandleader, conductor, film score composer, violinist, rapper
    occ: ['Q177220', 'Q639669', 'Q488205', 'Q36834', 'Q753110', 'Q855091', 'Q386854', 'Q130857', 'Q55960555',
      'Q486748', 'Q60723829', 'Q12374149', 'Q15981151', 'Q806349', 'Q158852', 'Q1415090', 'Q1259917', 'Q2252262'],
    weak: ['Q183945', 'Q822146'], // record producer, lyricist
  },
  band: {
    q: 'What band/music group was trending yesterday?', noun: 'bands', kind: 'band', tag: 'Music', parent: 'music',
    help: 'Bands, groups and duos, not solo artists.', was: ['Name a band or music group'],
    about: 'a band, music group or duo',
    // musical group, rock band, musical ensemble, musical duo, girl group, boy band
    types: ['Q215380', 'Q5741069', 'Q2088357', 'Q9212979', 'Q641066', 'Q216337'],
  },
  sport: {
    q: 'What athlete/coach was trending yesterday?', noun: 'sports', kind: 'athlete', tag: 'Sports', people: true, cap: 8000,
    fuzzy: true, help: 'Any sport: players, drivers, golfers, coaches, managers.', was: ['Name an athlete or coach', 'Name an athlete or coach in the news'],
    about: 'a person known mainly as an athlete, coach or sports manager in a sport not listed separately (tennis, golf, racing, cricket, hockey, ...)',
    words: /\b(athlete|player|golfer|cricketer|cyclist|swimmer|sprinter|runner|skier|skater|gymnast|jockey|racing driver|driver|tennis|coach|manager|sportsman|sportswoman|sportsperson|olympian|olympic|rugby|hockey|fencer|rower|chess|grandmaster|competitor|racer|bodybuilder)\b/i,
    // athlete, tennis player, cricketer, chess player, ice hockey player, head coach, futsal player, racing driver, racing automobile driver,
    // golfer, swimmer, volleyball player, coach, athletics competitor, fencer, rower, sprinter
    occ: ['Q2066131', 'Q10833314', 'Q12299841', 'Q10873124', 'Q11774891', 'Q3246315', 'Q18515558', 'Q378622', 'Q10349745',
      'Q11303721', 'Q10843402', 'Q15117302', 'Q41583', 'Q11513337', 'Q13381863', 'Q13382576', 'Q4009406'],
  },
  soccer: {
    q: 'What soccer player/manager was trending yesterday?', noun: 'soccer', kind: 'soccer player', tag: 'Soccer', people: true, parent: 'sport',
    help: 'Any league or country, past or present.', was: ['Name a soccer player or manager'],
    about: 'a soccer (association football) player, coach or manager',
    words: /\b(footballer|soccer|association football|football (player|manager|coach|executive|pundit|administrator|referee|club owner))\b/i,
    occ: ['Q937857', 'Q628099'], // association football player, association football coach
  },
  football: {
    q: 'What NFL/college football player/coach was trending yesterday?', noun: 'American football', kind: 'football player', tag: 'Football', people: true, parent: 'sport',
    help: 'American football, past or present.', was: ['Name an NFL or college football player or coach', 'Name an American football player or coach'],
    about: 'an American football player or coach (NFL or college)',
    words: /\b(american football|canadian football|college football|professional football|gridiron|quarterback|linebacker|running back|wide receiver|nfl)\b/i,
    occ: ['Q19204627', 'Q42331263'], // American football player, American football coach
  },
  basketball: {
    q: 'What basketball player/coach was trending yesterday?', noun: 'basketball', kind: 'basketball player', tag: 'Basketball', people: true, parent: 'sport',
    help: 'NBA, WNBA, college or overseas, past or present.', was: ['Name a basketball player or coach'],
    about: 'a basketball player or coach',
    words: /\b(basketball|nba|wnba)\b/i,
    occ: ['Q3665646', 'Q5137571'], // basketball player, basketball coach
  },
  baseball: {
    q: 'What baseball player/manager was trending yesterday?', noun: 'baseball', kind: 'baseball player', tag: 'Baseball', people: true, parent: 'sport',
    help: 'MLB or anywhere else, past or present.', was: ['Name a baseball player or manager'],
    about: 'a baseball player or manager',
    words: /\b(baseball|pitcher|outfielder|infielder|shortstop|catcher|mlb)\b/i,
    occ: ['Q10871364'], // baseball player
  },
  fighter: {
    q: 'What boxer/UFC fighter/pro wrestler was trending yesterday?', noun: 'combat sports', kind: 'fighter', tag: 'Fighting', people: true, parent: 'sport',
    help: 'Boxing, MMA, WWE and other combat sports.', was: ['Name a boxer, UFC fighter or pro wrestler', 'Name a boxer, UFC fighter or wrestler'],
    about: 'a boxer, mixed martial artist (UFC) or professional wrestler (WWE)',
    words: /\b(boxer|wrestler|wrestling|mixed martial|mma|kickboxer|fighter|ufc|boxing|martial artist|muay thai)\b/i,
    occ: ['Q11338576', 'Q11607585', 'Q13474373'], // boxer, mixed martial arts fighter, professional wrestler
  },
  pol: {
    q: 'What politician was trending yesterday?', noun: 'politics', kind: 'politician', tag: 'Politics', people: true, cap: 8000,
    help: 'Presidents, prime ministers, senators, mayors, judges: any country, past or present.', was: ['Name a politician', 'Name a politician in the news'],
    about: 'a person known mainly as a politician, head of state, judge, diplomat or government official',
    words: /\b(politician|president|vice president|prime minister|premier|senator|representative|congress(man|woman|person)?|governor|mayor|minister|secretary|statesman|stateswoman|stateperson|member of (parliament|the)|mp|chancellor|diplomat|ambassador|judge|justice|attorney general|solicitor general|prefect|political (adviser|advisor|aide|strategist|operative)|first lady|dictator|leader|official|civil servant|revolutionary|activist|lawyer|speaker)\b/i,
    occ: ['Q82955', 'Q193391', 'Q372436', 'Q30461', 'Q16533', 'Q132050'], // politician, diplomat, statesperson, president, judge, governor
  },
  royal: {
    q: 'What king/queen/royal was trending yesterday?', noun: 'royals', kind: 'royal', tag: 'Royals', people: true,
    help: 'Any royal family, today or in history.', was: ['Name a king, queen or royal'],
    about: 'a king, queen, prince, princess or other royal or noble, now or in history',
    words: /\b(king|queen|emperor|empress|prince|princess|monarch|duke|duchess|pharaoh|sultan|tsar|czar|shah|royal|consort|crown|heir|regent|noble|nobleman|noblewoman|aristocrat|earl|countess|baron|baroness|ruler|khan|archduke|archduchess|empire|dynasty|house of|peer)\b/i,
    occ: ['Q116', 'Q1097498'], // monarch, ruler
    weak: ['Q2478141'], // aristocrat
  },
  exec: {
    q: 'What CEO/founder/investor was trending yesterday?', noun: 'business', kind: 'business figure', tag: 'Business', people: true,
    fuzzy: true, help: 'Business leaders and billionaires.', was: ['Name a CEO, founder or investor', 'Name a business leader or investor in the news'],
    about: 'a person known mainly as a business executive, founder, investor or billionaire',
    words: /\b(businessman|businesswoman|businessperson|business executive|entrepreneur|executive|ceo|investor|founder|co-founder|billionaire|banker|financier|industrialist|magnate|tycoon|venture capitalist|philanthropist|inventor|hedge fund|money manager)\b/i,
    // businessperson, entrepreneur, chief executive officer, banker, business executive, financier, music executive
    occ: ['Q43845', 'Q131524', 'Q484876', 'Q806798', 'Q2961975', 'Q1979607', 'Q3089940'],
    weak: ['Q557880', 'Q12362622', 'Q205375', 'Q1062083'], // investor, philanthropist, inventor, billionaire
  },
  author: {
    q: 'What author was trending yesterday?', noun: 'authors', kind: 'author', tag: 'Books', people: true,
    help: 'Novelists, poets, playwrights: anyone known mainly for writing.', was: ['Name an author', 'Name an author in the news'],
    about: 'a person known mainly as a novelist, poet, playwright or other writer',
    words: /\b(writer|novelist|author|poet|playwright|dramatist|essayist|screenwriter|columnist|memoirist|lyricist)\b/i,
    occ: ['Q6625963', 'Q49757', 'Q4853732', 'Q18844224', 'Q214917'], // novelist, poet, children's writer, science fiction writer, playwright
    weak: ['Q482980', 'Q36180'], // author, writer
  },

  // ---------------------------------------------------------------- works
  film: {
    q: 'What movie was trending yesterday?', noun: 'movies', kind: 'movie', tag: 'Film', cap: 8000,
    help: 'Any movie or film series, new or old.', was: ['Name a movie', 'Name a movie people are reading about'],
    about: 'a movie or film series',
    // film, feature film, animated film, television film, 3D film, short film, documentary film, film series
    types: ['Q11424', 'Q24869', 'Q202866', 'Q506240', 'Q229390', 'Q24862', 'Q93204', 'Q24856'],
  },
  tv: {
    q: 'What TV show was trending yesterday?', noun: 'TV shows', kind: 'TV show', tag: 'TV',
    fuzzy: true, help: 'Any series, reality show or miniseries, new or old (anime has its own).', was: ['Name a TV show', 'Name a TV show people are reading about'],
    about: 'a TV series, show, miniseries or reality show (not anime)',
    // television series, miniseries, web series, television series episode, television series season, television program,
    // animated television series, animated series
    types: ['Q5398426', 'Q1259759', 'Q526877', 'Q21191270', 'Q3464665', 'Q15416', 'Q117467246', 'Q581714'],
  },
  anime: {
    q: 'What anime/manga was trending yesterday?', noun: 'anime and manga', kind: 'anime', tag: 'Anime',
    fuzzy: true, help: 'Series, films or manga.', was: ['Name an anime or manga'],
    about: 'an anime series or film, or a manga',
    types: ['Q63952888', 'Q21198342', 'Q20650540', 'Q1107'], // anime television series, manga series, anime film, anime
  },
  game: {
    q: 'What video game was trending yesterday?', noun: 'video games', kind: 'video game', tag: 'Gaming',
    help: 'Any game or game series, any platform.', was: ['Name a video game'],
    about: 'a video game or video game series',
    types: ['Q7889', 'Q7058673', 'Q112144412'], // video game, video game series, esports discipline
  },
  song: {
    q: 'What song was trending yesterday?', noun: 'songs', kind: 'song', tag: 'Music',
    fuzzy: true, help: 'The song itself, not who sings it. New or old.', was: ['Name a song', 'Name a song people are reading about'],
    about: 'a song or single',
    types: ['Q134556', 'Q7366', 'Q105543609', 'Q207628'], // single, song, musical work/composition, composed musical work
  },
  album: {
    q: 'What album was trending yesterday?', noun: 'albums', kind: 'album', tag: 'Music',
    fuzzy: true, help: 'The album itself, not who made it. New or old.', was: ['Name an album', 'Name an album people are reading about'],
    about: 'an album or EP',
    types: ['Q482994', 'Q208569', 'Q169930', 'Q4176708'], // album, studio album, extended play, soundtrack album
  },
  book: {
    q: 'What book was trending yesterday?', noun: 'books', kind: 'book', tag: 'Books',
    fuzzy: true, help: 'The book itself, not its author: novels, nonfiction, series.', was: ['Name a book', 'Name a book people are reading about'],
    about: 'a book, novel, book series or comic series',
    // literary work, novel, novel series, written work, book, comic book series, non-fiction literary work
    types: ['Q7725634', 'Q8261', 'Q1667921', 'Q47461344', 'Q571', 'Q14406742', 'Q20540385'],
  },
  character: {
    q: 'What fictional character was trending yesterday?', noun: 'characters', kind: 'fictional character', tag: 'Characters',
    fuzzy: true, help: 'From movies, TV, books, comics or games: the character, not the actor.', was: ['Name a fictional character'],
    about: 'a fictional character (from film, TV, books, comics, games or anime)',
    // fictional character, fictional human, film character, television character, literary character, comics character,
    // animated character, video game character
    types: ['Q95074', 'Q15632617', 'Q15773347', 'Q15773317', 'Q3658341', 'Q1114461', 'Q15711870', 'Q1569167'],
  },

  // ---------------------------------------------------------------- companies, products, teams
  company: {
    q: 'What company/brand was trending yesterday?', noun: 'companies', kind: 'company', tag: 'Business',
    help: 'Any business: tech, retail, airlines, carmakers, studios, food and drink.', was: ['Name a company or brand', 'Name a company or brand in the news'],
    about: 'a company, brand, airline, carmaker, studio or TV channel',
    // business, company, enterprise, public company, brand, trademark, video game developer, television channel, airline,
    // automobile manufacturer, film production company
    types: ['Q4830453', 'Q783794', 'Q6881511', 'Q891723', 'Q431289', 'Q167270', 'Q210167', 'Q2001305', 'Q46970', 'Q786820', 'Q1762059'],
  },
  app: {
    q: 'What app/website was trending yesterday?', noun: 'apps and websites', kind: 'website', tag: 'Tech',
    help: 'Apps, websites, social networks, AI chatbots, software.', was: ['Name an app or website', 'Name an app, website or social network'],
    about: 'an app, website, social network, online service or piece of software',
    // website, software, service on Internet, application software, online service, mobile app, social networking service
    types: ['Q35127', 'Q7397', 'Q1668024', 'Q166142', 'Q19967801', 'Q620615', 'Q3220391'],
  },
  car: {
    q: 'What car model was trending yesterday?', noun: 'cars', kind: 'car', tag: 'Cars',
    fuzzy: true, help: 'A model, like a pickup or a sports car, not the carmaker.', was: ['Name a car model', 'Name a car people are reading about'],
    about: 'a car model',
    types: ['Q3231690', 'Q59773381'], // car model, car model series
  },
  team: {
    q: 'What sports team was trending yesterday?', noun: 'teams', kind: 'sports team', tag: 'Sports',
    fuzzy: true, help: 'Clubs and national teams in any sport or league.', was: ['Name a sports team', 'Name a sports team or club'],
    about: 'a sports team, club or national team',
    // association football club, American football team, basketball team, college sports team, baseball team, ice hockey team,
    // national association football team, sports team, sports club
    types: ['Q476028', 'Q17156793', 'Q13393265', 'Q18558301', 'Q13027888', 'Q4498974', 'Q6979593', 'Q12973014', 'Q847017'],
  },

  // ---------------------------------------------------------------- the world
  country: {
    q: 'What country was trending yesterday?', noun: 'countries', kind: 'country', tag: 'World',
    help: 'Any country in the world, today or in history.', was: ['Name a country', 'Name a country in the news'],
    about: 'a country, now or in history',
    types: ['Q6256', 'Q3624078', 'Q112099', 'Q3024240'], // country, sovereign state, island country, historical country
  },
  city: {
    q: 'What city was trending yesterday?', noun: 'cities', kind: 'city', tag: 'World',
    help: 'Any city or town in the world.', was: ['Name a city', 'Name a city in the news'],
    about: 'a city or town',
    // big city, city, city in the United States, largest city, metropolis, port city, national capital, county seat
    types: ['Q1549591', 'Q515', 'Q1093829', 'Q51929311', 'Q200250', 'Q2264924', 'Q108178728', 'Q62049'],
  },
  animal: {
    q: 'What animal was trending yesterday?', noun: 'animals', kind: 'animal', tag: 'Nature',
    fuzzy: true, help: 'Any animal, species or breed (plants count too).', was: ['Name an animal', 'Name an animal people are reading about'],
    about: 'an animal, plant or other species, or a breed',
    types: ['Q16521', 'Q39367', 'Q43577', 'Q55983715'], // taxon, dog breed, cat breed, organisms known by a particular common name
  },

  // ---------------------------------------------------------------- seasonal
  xmas: {
    q: 'What Christmas movie/song/character was trending yesterday?', was: ['Name a Christmas movie, song or character'], fuzzy: true, help: 'Anything Christmas: movies, songs, carols, characters, traditions.',
    noun: 'Christmas', kind: 'Christmas classic', tag: 'Christmas',
    season: {
      from: '11-25', to: '12-26',
      // Christmas film, Christmas music, Christmas carol, Christmas fiction, Christmas tradition, Christmas character,
      // Christmas gift-bringer, Christmas television special, Christmas episode, Christmas (main subject), Santa Claus (main subject)
      tags: ['Q28026639', 'Q1443316', 'Q503354', 'Q77762397', 'Q717040', 'Q115518362', 'Q6567237', 'Q137659386', 'Q79766755', 'Q19809', 'Q315796'],
    },
  },
  horror: {
    q: 'What horror movie/show/game was trending yesterday?', was: ['Name a horror movie, show or game'], fuzzy: true, help: 'Horror and slasher movies, shows, games and books, new or old.',
    noun: 'horror', kind: 'horror story', tag: 'Halloween',
    season: {
      from: '10-01', to: '10-31',
      // horror film, slasher film, supernatural horror film, zombie film, teen horror film, horror television series,
      // horror video game, survival horror, horror literature, Halloween (main subject)
      tags: ['Q200092', 'Q853630', 'Q43911809', 'Q3072049', 'Q127738900', 'Q20220309', 'Q11338014', 'Q333967', 'Q193606', 'Q251868'],
    },
  },
  romance: {
    q: 'What romantic movie/show was trending yesterday?', was: ['Name a romantic movie or show'], fuzzy: true, help: 'Romance and rom-coms: movies, shows and books, new or old.',
    noun: 'romance', kind: 'love story', tag: "Valentine's",
    season: {
      from: '02-01', to: '02-14',
      // romance film, romantic comedy, romantic comedy film, romantic drama film, romantic television drama, romance novel,
      // Valentine's Day (main subject)
      tags: ['Q1054574', 'Q860626', 'Q118612349', 'Q117536422', 'Q19952572', 'Q858330', 'Q37587'],
    },
  },

  // ---------------------------------------------------------------- in the news (GDELT: articles that named them yesterday)
  news: {
    q: 'Who was in the news yesterday?', was: ['Name a person in the news'], fuzzy: true, help: 'Anyone news stories named yesterday: politicians, celebrities, athletes, business leaders.',
    noun: 'people in the news', kind: 'person', tag: 'News', people: true,
    news: { of: ['actor', 'comedian', 'director', 'host', 'creator', 'model', 'music', 'sport', 'pol', 'royal', 'exec', 'author'] }, blocks: ['newsPol', 'newsSport', 'newsStar'],
  },
  newsPol: {
    q: 'What politician was in the news yesterday?', was: ['Name a politician in the news'], help: 'Presidents, lawmakers, officials and royals, any country.',
    noun: 'politicians in the news', kind: 'political figure', tag: 'Politics', people: true,
    news: { of: ['pol', 'royal'] }, blocks: ['pol', 'royal'],
  },
  newsSport: {
    q: 'What athlete/coach was in the news yesterday?', was: ['Name an athlete or coach in the news'], help: 'Any sport, any league.',
    noun: 'athletes in the news', kind: 'athlete', tag: 'Sports', people: true,
    news: { of: ['sport'] }, blocks: ['sport'],
  },
  newsStar: {
    q: 'What celebrity was in the news yesterday?', was: ['Name a celebrity in the news'], fuzzy: true, help: 'Actors, musicians, comedians, TV hosts, directors, models, influencers.',
    noun: 'celebrities in the news', kind: 'celebrity', tag: 'Celebrity', people: true,
    news: { of: ['actor', 'comedian', 'director', 'host', 'creator', 'model', 'music'] },
  },
  newsBiz: {
    q: 'What company/business leader was in the news yesterday?', was: ['Name a company or business leader in the news'], fuzzy: true, help: 'Companies, brands, apps, CEOs, founders and investors.',
    noun: 'business in the news', kind: 'business', tag: 'Business',
    news: { of: ['exec', 'company', 'app'] }, blocks: ['exec', 'company', 'app'],
  },

  // ---------------------------------------------------------------- from elsewhere
  twitch: {
    q: 'What Twitch streamer was trending yesterday?', was: ['Name a Twitch streamer'], fuzzy: true, help: 'Anyone who streamed on Twitch yesterday, any language: their name or their channel name.',
    noun: 'Twitch streamers', kind: 'online creator', tag: 'Internet', source: 'twitch', blocks: ['creator'],
  },

  // ---------------------------------------------------------------- retired (older editions)
  tech: { q: 'Name a company, app or game in the news', noun: 'tech', kind: 'company, app or game', tag: 'Tech', retired: true },
  biz: { q: 'Name a business leader or creator in the news', noun: 'business', kind: 'business leader or creator', tag: 'Business', people: true, retired: true },
};

/** Categories things are sorted into (Wikidata, Claude) and asked from, in rotation. */
export const ACTIVE_CATS = Object.keys(CATEGORIES).filter((k) => !CATEGORIES[k].retired && !CATEGORIES[k].season && !CATEGORIES[k].news && !CATEGORIES[k].source);
/** Everything in rotation: ACTIVE_CATS and the ones with answers from elsewhere (Twitch). */
export const ROTATION_CATS = Object.keys(CATEGORIES).filter((k) => !CATEGORIES[k].retired && !CATEGORIES[k].season && !CATEGORIES[k].news);
/** Seasonal categories: asked in their season, ahead of the rotation. */
export const SEASONAL = Object.keys(CATEGORIES).filter((k) => CATEGORIES[k].season);
/** In-the-news categories: NEWS_PER_DAY of them every day. */
export const NEWS_CATS = Object.keys(CATEGORIES).filter((k) => CATEGORIES[k].news && !CATEGORIES[k].retired);
/** The in-the-news categories an item can be an answer to, by its own category (a soccer player: athletes, people). */
export function newsCatsOf(cat: string): string[] {
  // The people ones take people only: a band is part of music, but not "a person in the news".
  return NEWS_CATS.filter((n) => (!CATEGORIES[n].people || !!CATEGORIES[cat]?.people) && CATEGORIES[n].news!.of.some((o) => o === cat || o === parentOf(cat)));
}
/** The category a question asks about (its wording now or before). */
export function categoryOfQuestion(q: string): string | undefined {
  // Today's wording first: a category's old wording (`was`) can be another category's question now.
  const keys = Object.keys(CATEGORIES);
  // Among old wordings the later category wins: "... in the news" was once the plain categories' wording, and is
  // the in-the-news ones' (listed last) since.
  return keys.find((k) => CATEGORIES[k].q === q) ?? [...keys].reverse().find((k) => CATEGORIES[k].was?.includes(q));
}

/** Wikidata genre/subject/type → the seasonal categories it puts an item in (its own category aside). */
export const SEASON_TAGS: Record<string, string[]> = {};
for (const c of SEASONAL) for (const t of CATEGORIES[c].season!.tags) (SEASON_TAGS[t] ??= []).push(c);
/** The seasonal categories a thing (not a person) is part of, from its types, genres and main subjects. */
export function seasonsOf(ids: string[]): string[] {
  return [...new Set(ids.flatMap((t) => SEASON_TAGS[t] ?? []))];
}
/** Whether a seasonal category is in season on a date (YYYY-MM-DD). */
export function inSeason(c: string, date: string): boolean {
  const s = CATEGORIES[c]?.season, md = date.slice(5);
  return !!s && (s.from <= s.to ? md >= s.from && md <= s.to : md >= s.from || md <= s.to);
}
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
/**
 * A category needs this many entries that day to be asked: fewer possible answers isn't much fun, and the tiers
 * (shares of the list) get coarse.
 */
export const MIN_LIST = 800;
/** The same for a seasonal list. */
export const MIN_SEASONAL = MIN_LIST;
/** A category surges when its top answers got this many times their usual views (a final, an awards night, a death). */
export const SURGE = 1.6;
/** In-the-news questions a day. */
export const NEWS_PER_DAY = 2;
/** At most this many surging categories jump the rotation a day. */
export const MAX_SURGING = 2;
/** Days of history a category needs before it can surge. */
export const SURGE_DAYS = 5;

/**
 * How far above its usual a category is today: the day's `heat` (its top answers' views) over its median for the
 * days before. Undefined without SURGE_DAYS days of history.
 */
export function surgeOf(today: number, before: number[]): number | undefined {
  if (before.length < SURGE_DAYS) return undefined;
  const s = [...before].sort((a, b) => a - b), m = s.length >> 1;
  const median = s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  return median > 0 ? today / median : undefined;
}

export interface PickOptions {
  /** The edition's date (YYYY-MM-DD), for seasonal categories. */
  date?: string;
  /** Each category's surge today (`surgeOf`). */
  surge?: Record<string, number>;
  /**
   * Categories whose top answers repeat the last few days' (`repeatsOf`): they wait, so the day isn't yesterday's
   * answers again. Asked only if there aren't enough others.
   */
  repeats?: Set<string>;
}

/** A category repeats when one of its top this-many answers was a top answer recently. */
export const REPEAT_TOP = 3;
/** Days back a top answer counts as recent. */
export const REPEAT_DAYS = 2;
/**
 * The categories whose top REPEAT_TOP answers include one of `recent` (normalized names of the last REPEAT_DAYS days'
 * top answers): Jensen Huang the #2 business leader on Dec 3 and #2 in the news on Dec 4.
 */
export function repeatsOf(tops: Record<string, string[]>, recent: Set<string>, key: (s: string) => string): Set<string> {
  return new Set(Object.entries(tops).filter(([, names]) => names.slice(0, REPEAT_TOP).some((n) => recent.has(key(n)))).map(([c]) => c));
}

/**
 * The day's What's Hot categories, HOT_PER_DAY of them, at most one per family:
 *   1. a seasonal category in season (with MIN_SEASONAL entries), unless asked within its `every` days;
 *   2. NEWS_PER_DAY in-the-news categories (MIN_LIST entries), the ones asked longest ago first; each also keeps
 *      the categories it `blocks` out of the day (any category's `blocks` count, both ways);
 *   3. up to MAX_SURGING categories surging today (SURGE+, biggest first), unless asked yesterday;
 *   4. the rest by rotation: of those with MIN_LIST entries, the ones asked longest ago first (`lastAsked`: days since
 *      each was last asked; never = first of all), ties in a shuffled order.
 * A category whose top answers repeat the last few days' (`repeats`) waits: it's skipped in 1 to 3 and goes after
 * the others in 4. If that leaves too few, the family rule is dropped.
 */
export function pickCategories(sizes: Record<string, number>, lastAsked: Record<string, number>, shuffle: <T>(a: T[]) => T[], opts: PickOptions = {}): string[] {
  const ago = (c: string) => lastAsked[c] ?? NEVER;
  const fresh = (c: string) => !opts.repeats?.has(c);
  const out: string[] = [], families = new Set<string>();
  const blocks = (c: string) => (CATEGORIES[c].blocks ?? []).map(familyOf);
  const add = (c: string) => {
    if (out.length >= HOT_PER_DAY || out.includes(c) || families.has(familyOf(c)) || blocks(c).some((f) => families.has(f))) return false;
    out.push(c);
    for (const f of [familyOf(c), ...blocks(c)]) families.add(f);
    return true;
  };
  if (opts.date) {
    for (const c of SEASONAL) {
      if (inSeason(c, opts.date) && (sizes[c] ?? 0) >= MIN_SEASONAL && ago(c) >= (CATEGORIES[c].season!.every ?? 2) && fresh(c)) add(c);
    }
  }
  let news = 0;
  for (const c of shuffle(NEWS_CATS.filter((c) => (sizes[c] ?? 0) >= MIN_LIST && fresh(c))).sort((a, b) => ago(b) - ago(a))) {
    if (news < NEWS_PER_DAY && add(c)) news++;
  }
  const ready = shuffle(ROTATION_CATS.filter((c) => (sizes[c] ?? 0) >= MIN_LIST));
  const surging = ready.filter((c) => (opts.surge?.[c] ?? 0) >= SURGE && ago(c) >= 2 && fresh(c)).sort((a, b) => opts.surge![b] - opts.surge![a]);
  let n = 0;
  for (const c of surging) if (n < MAX_SURGING && add(c)) n++;
  const rotation = ready.sort((a, b) => Number(fresh(b)) - Number(fresh(a)) || ago(b) - ago(a));
  for (const c of rotation) add(c);
  for (const c of rotation) if (out.length < HOT_PER_DAY && !out.includes(c)) out.push(c);
  return out;
}
