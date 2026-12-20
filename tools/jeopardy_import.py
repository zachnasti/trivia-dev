# Converts the Jeopardy! clue dataset (github.com/jwolle1/jeopardy_clue_dataset) into zTrivia question sets.
# Usage: python3 tools/jeopardy_import.py combined_season1-42.tsv public/packs 2000
# Writes public/packs/jx-*.json and jx-index.json; copy the jx-index.json entries into index.json (raise v to push changes), then delete it.
# Keeps straight-knowledge board categories only, drops clues that need a picture or sound, mention "now"/"current",
# or have multi-part answers, and samples a fixed number per set (seeded, so reruns give the same sets).
import csv, re, json, random, sys, os, math, collections, unicodedata
csv.field_size_limit(10**7)
SRC, OUT, PER = sys.argv[1], sys.argv[2], int(sys.argv[3])
L = lambda s: [x.strip() for x in s.split(';')]
SETS = {
 'jx-geo': ('Jeopardy! Geography', {
   'World Geography': L('WORLD GEOGRAPHY;GEOGRAPHY;COUNTRIES OF THE WORLD;EUROPE;AFRICA;ASIA;CANADA;EUROPEAN GEOGRAPHY;ASIAN GEOGRAPHY;DESERTS'),
   'U.S. Geography': L('U.S. GEOGRAPHY;U.S. STATES;THE 50 STATES;U.S. CITIES'),
   'Capitals': L('WORLD CAPITALS;STATE CAPITALS;EUROPEAN CAPITALS'),
   'Cities': L('WORLD CITIES;EUROPEAN CITIES'),
   'Water': L('BODIES OF WATER;LAKES & RIVERS;RIVERS;SEAS;LAKES;U.S. BODIES OF WATER;U.S. RIVERS'),
   'Islands & Mountains': L('ISLANDS;MOUNTAINS')}),
 'jx-hist': ('Jeopardy! History', {
   'World History': L('WORLD HISTORY;HISTORY;MODERN HISTORY;THE 20th CENTURY;THE 20TH CENTURY;THE 19th CENTURY;THE 18th CENTURY;THE 17th CENTURY;THE 16th CENTURY;CHINESE HISTORY;ASIAN HISTORY;AFRICAN HISTORY;WORLD WAR I;WORLD WAR II;BATTLES;HISTORIC DOCUMENTS'),
   'American History': L('AMERICAN HISTORY;U.S. HISTORY;THE CIVIL WAR;19th CENTURY AMERICA;20th CENTURY AMERICA;18th CENTURY AMERICA;THE AMERICAN REVOLUTION;AMERICAN REVOLUTION;THE REVOLUTIONARY WAR;HISTORIC AMERICANS'),
   'European History': L('EUROPEAN HISTORY;BRITISH HISTORY;FRENCH HISTORY;THE FRENCH REVOLUTION;THE VIKINGS'),
   'Ancient History': L('ANCIENT HISTORY;ANCIENT TIMES;ANCIENT ROME;ANCIENT EGYPT;ANCIENT GREECE'),
   'Presidents': L('U.S. PRESIDENTS;PRESIDENTS;VICE PRESIDENTS;FIRST LADIES;PRESIDENTIAL TRIVIA;PRESIDENTIAL NICKNAMES'),
   'People & Rulers': L('HISTORIC NAMES;EXPLORERS;WORLD LEADERS;ROYALTY;BRITISH ROYALTY;KINGS & QUEENS;PEOPLE IN HISTORY;WOMEN IN HISTORY;HISTORIC PEOPLE;HISTORIC WOMEN;HISTORIC NICKNAMES')}),
 'jx-sci': ('Jeopardy! Science & Nature', {
   'General Science': L('SCIENCE;GENERAL SCIENCE;PHYSICAL SCIENCE;SCIENCE & NATURE;SCIENCE CLASS;LIFE SCIENCE;EARTH SCIENCE;SCIENTISTS;MEN OF SCIENCE'),
   'Physics & Chemistry': L('CHEMISTRY;PHYSICS;THE ELEMENTS;NUCLEAR PHYSICS'),
   'Biology & Medicine': L('BIOLOGY;MEDICINE;HEALTH & MEDICINE;ANATOMY;THE HUMAN BODY;THE BODY HUMAN;MEDICAL HISTORY;MARINE BIOLOGY'),
   'Animals': L('ANIMALS;MAMMALS;ZOOLOGY;BIRDS;INSECTS;FISH;THE ANIMAL KINGDOM;DINOSAURS;ANIMAL GROUPS'),
   'Plants & Earth': L('BOTANY;NATURE;WEATHER;GEOLOGY;TREES;PLANTS & TREES;PLANTS'),
   'Space & Inventions': L('ASTRONOMY;MAN IN SPACE;SPACE EXPLORATION;INVENTORS;INVENTIONS;INVENTORS & INVENTIONS;MATH;MATHEMATICS')}),
 'jx-lit': ('Jeopardy! Literature', {
   'Literature': L('LITERATURE;WORLD LITERATURE;ENGLISH LITERATURE;BRITISH LITERATURE;FRENCH LITERATURE;19th CENTURY LITERATURE;LITERARY HODGEPODGE;LITERARY TERMS;LITERARY ALLUSIONS'),
   'Authors': L('AUTHORS;BOOKS & AUTHORS;WOMEN AUTHORS;AMERICAN AUTHORS;BRITISH AUTHORS;20th CENTURY AUTHORS;NAME THE AUTHOR;AMERICAN LITERATURE'),
   'Novels & Characters': L('FICTIONAL CHARACTERS;LITERARY CHARACTERS;NOVELS;FICTION;NOVEL CHARACTERS;NOVELS & NOVELISTS;20th CENTURY NOVELS;FIRST NOVELS;HISTORICAL NOVELS;HISTORICAL FICTION;NONFICTION'),
   'Shakespeare': L("SHAKESPEARE;SHAKESPEAREAN CHARACTERS;SHAKESPEARE'S WOMEN"),
   'Poetry': L('POETRY;POETS & POETRY;POETS;AMERICAN POETRY'),
   'Theatre': L('THEATRE;THEATER;DRAMA;PLAYWRIGHTS;PLAYS & PLAYWRIGHTS')}),
 'jx-arts': ('Jeopardy! Art & Classical Music', {
   'Art & Artists': L('ART;ARTISTS;ART & ARTISTS;THE ARTS'),
   'Sculpture & Architecture': L('SCULPTURE;SCULPTORS;ARCHITECTURE;ARCHITECTS;DECORATIVE ARTS'),
   'Museums': L('MUSEUMS;U.S. MUSEUMS'),
   'Classical Music': L('CLASSICAL MUSIC;COMPOSERS;CLASSICAL COMPOSERS;MUSICAL INSTRUMENTS'),
   'Opera & Ballet': L('OPERA;OPERA CHARACTERS;BALLET')}),
 'jx-words': ('Jeopardy! Words & Language', {
   'Word Origins': L('WORD ORIGINS;WORD & PHRASE ORIGINS;ETYMOLOGY;MYTHOLOGICAL WORDS & PHRASES'),
   'Vocabulary': L('VOCABULARY;IN THE DICTIONARY;ODD WORDS;WORDS;4-SYLLABLE WORDS;5-SYLLABLE WORDS;GRAMMAR'),
   'Foreign Words': L('FOREIGN WORDS & PHRASES;FOREIGN PHRASES;FROM THE FRENCH;FROM THE LATIN;LANGUAGES;OFFICIAL LANGUAGES'),
   'Words by Length': [f'{n}-LETTER WORDS' for n in range(3, 16)],
   'Crossword Clues': [f'CROSSWORD CLUES "{c}\\"' for c in 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'] + [f'CROSSWORD CLUES "{c}"' for c in 'ABCDEFGHIJKLMNOPQRSTUVWXYZ']}),
 'jx-rel': ('Jeopardy! Religion, Myth & Philosophy', {
   'Religion': L('RELIGION;WORLD RELIGION;WORLD RELIGIONS;RELIGIOUS LEADERS;SAINTS;PATRON SAINTS'),
   'The Bible': L('THE BIBLE;THE OLD TESTAMENT;OLD TESTAMENT;THE NEW TESTAMENT;NEW TESTAMENT;BOOKS OF THE BIBLE'),
   'Mythology': L('MYTHOLOGY;MYTHS & LEGENDS;GREEK MYTHOLOGY;NORSE MYTHOLOGY;WOMEN IN MYTHOLOGY'),
   'Philosophy': L('PHILOSOPHY;PHILOSOPHERS')}),
}
CAT = {}
for sid, (_, m) in SETS.items():
  for sub, cats in m.items():
    for c in cats: CAT[c] = (sid, sub)

MEDIA = re.compile(r'seen here|shown here|pictured|this picture|clue crew|\(hi,|heard here|video|audio|\(sarah|\(jimmy|\(cheryl|\(jon |\(kelly|\(alex|<|http|\[|this category|these answers|in this clip|on the monitor|displayed|as you can see|you see|listen|on the map|this map', re.I)
DATED = re.compile(r"\b(current|currently|now|nowadays|this year|last year|recent|recently|today|today's|latest|newest|reigning|so far|still alive|living|presently|upcoming|next year|this season|this month|at present|to date)\b", re.I)
BADANS = re.compile(r'\((1|2|3|one|two|three|any|either|all|both) (of|\d)|\bof the following|accept|alternate|\?|\.\.\.|/|\bor\b.*\bor\b', re.I)

def unesc(s): return s.replace('\\"', '"').replace("\\'", "'").replace('\\\\', '\\').strip()
def title(c):
  c = unesc(c).title()
  c = re.sub(r"'S\b", "'s", c).replace('Ii', 'II')
  c = re.sub(r'(?<=\s)(Of|The|And|In|On|At|To|For|From|A|An|With)\b', lambda m: m.group(1).lower(), c)
  c = re.sub(r'(\d)(St|Nd|Rd|Th)\b', lambda m: m.group(1) + m.group(2).lower(), c)
  return c

def clean_answer(a):
  a = unesc(a)
  alts = []
  m = re.search(r'\(or ([^)]*)\)', a)
  if m: alts += [x.strip() for x in re.split(r',| or ', m.group(1)) if x.strip()]; a = (a[:m.start()] + a[m.end():]).strip()
  if BADANS.search(a) or ',' in re.sub(r'\(.*?\)', '', a): return None, None
  if ' or ' in a:
    x, y = [p.strip() for p in a.split(' or ', 1)]
    if len(x.split()) > 3 or len(y.split()) > 3 or '(' in x + y: return None, None
    a = x; alts.append(y)
  a = a.strip(' "\'').strip()
  a = re.sub(r'^(the|a|an) (?=\S)', '', a, flags=re.I)
  alts = [re.sub(r'^(the|a|an) ', '', z.strip(' "\''), flags=re.I) for z in alts]
  if not a or len(a) > 45 or len(re.sub(r'\(.*?\)', '', a).split()) > 6 or a.count('(') != a.count(')'): return None, None
  if not re.search(r'[A-Za-z0-9]', a) or a.lower() in ('true', 'false'): return None, None
  a = a[0].upper() + a[1:]
  return a, [z for z in alts if z and z.lower() != a.lower()]

def letters(s): return re.sub(r'[^A-Z]', '', unicodedata.normalize('NFD', s).upper())

rows = list(csv.DictReader(open(SRC, encoding='utf-8'), delimiter='\t'))
pool = collections.defaultdict(list); seen = set(); stats = collections.Counter()
for r in rows:
  key = CAT.get(r['category'])
  if not key: continue
  stats['in'] += 1
  if re.search(r'kids|teen|college|celebrity|high school', r['notes'], re.I): stats['notes'] += 1; continue
  clue = re.sub(r'\s*\(\d+( letters)?\)$', '', unesc(r['answer']))  # the crossword shows the length itself
  if not clue or len(clue) > 280 or MEDIA.search(clue): stats['media'] += 1; continue
  if DATED.search(clue): stats['dated'] += 1; continue
  a, alt = clean_answer(r['question'])
  if not a: stats['answer'] += 1; continue
  if letters(a) and letters(a) in letters(clue) and len(letters(a)) > 3: stats['giveaway'] += 1; continue
  k = (letters(a), clue.lower())
  if k in seen: continue
  seen.add(k)
  yr = int(r['air_date'][:4]); val = int(r['clue_value'] or 0)
  if r['air_date'] < '2001-11-26': val *= 2
  diff = 3 if r['round'] == '3' or val >= 1600 else 1 if val and val <= 400 else 2
  cat = title(r['category'])
  q = clue if len(clue.split()) >= 9 else f'{cat}: {clue}'
  pool[key[0]].append({'q': q, 'a': a, 'alt': alt, 'cat': key[1], 'diff': diff, 'tags': [cat.lower()], 'note': f'Jeopardy! clue, {yr}', '_w': yr, '_jc': r['category']})
print(dict(stats))

rnd = random.Random(42); index = []
for sid, (name, subs) in SETS.items():
  items = pool[sid]
  per = collections.Counter(x['_jc'] for x in items)
  # Weighted sample: newer clues, crossword-friendly answers, and no single board category swamping the set.
  def w(x):
    ln = len(letters(re.sub(r'\(.*?\)', ' ', x['a'])))
    return (2.0 if x['_w'] >= 2000 else 1.0) * (1.5 if 3 <= ln <= 13 and not re.search(r'\d', x['a']) else 1.0) / math.sqrt(per[x['_jc']])
  keyed = sorted(items, key=lambda x: -(rnd.random() ** (1 / w(x))))
  pick = keyed[:PER]
  pick.sort(key=lambda x: (x['cat'], x['q']))
  qs = []
  for i, x in enumerate(pick, 1):
    x = {k: v for k, v in x.items() if not k.startswith('_')}
    qs.append({'id': f'{sid}-{i:04d}', **x})
  pack = {'id': sid, 'name': name, 'note': 'Classic Jeopardy! clues, free recall.', 'v': 1, 'questions': qs}
  json.dump(pack, open(os.path.join(OUT, sid + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
  cats = sorted({q['cat'] for q in qs})
  index.append({'id': sid, 'name': name, 'note': pack['note'], 'v': 1, 'n': len(qs), 'cats': cats})
  print(sid, len(items), '->', len(qs), collections.Counter(q['cat'] for q in qs))
json.dump(index, open(os.path.join(OUT, 'jx-index.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
