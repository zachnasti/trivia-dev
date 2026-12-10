// Run: node test/voice.test.cjs  (checks typed and spoken free-recall matching against the starter deck)
const V = require('../public/voice.js');
const deck = require('../public/starter.json');
const q = s => { const x = deck.find(d => d.q.includes(s)); if (!x) throw new Error('No question containing: ' + s); return x };
let pass = 0, failN = 0;
function t(s, said, want) {
  const r = V.match(q(s), Array.isArray(said) ? said : [said]);
  r.ok === want ? pass++ : (failN++, console.log('FAIL', JSON.stringify(s), JSON.stringify(said), '->', JSON.stringify(r), 'wanted', want));
}
// Every answer and accepted alternative matches itself.
for (const x of deck) for (const a of [x.a, ...(x.alt || [])]) { const r = V.match(x, [a]); r.ok ? pass++ : (failN++, console.log('FAIL self', x.id, a)) }
// No multiple choice or true/false left in the deck.
for (const x of deck) (x.type === 'short' && !x.wrong && !/^(true|false)$/i.test(x.a)) ? pass++ : (failN++, console.log('FAIL type', x.id));

t('abundant gas', 'nitrogen', true); t('abundant gas', 'oxygen', false); t('abundant gas', 'its nitrogen', true);
t('general theory', 'Einstein', true); t('general theory', 'albert einstien', true); t('general theory', 'Albert', false); t('general theory', 'Newton', false);
t('ATP', 'mitochondria', true); t('ATP', 'mitocondria', true); t('ATP', 'nucleus', false);
t('Berlin Wall', '1989', true); t('Berlin Wall', 'nineteen eighty nine', true); t('Berlin Wall', '1988', false);
t('Hastings', 'ten sixty six', true); t('Hastings', '1066', true);
t('pi to two', 'three point one four', true); t('pi to two', '3.14', true); t('pi to two', '3.41', false);
t('symphonies', 'nine', true); t('symphonies', '9', true); t('symphonies', 'ten', false);
t('travel in a vacuum', '300,000', true); t('travel in a vacuum', 'three hundred thousand', true); t('travel in a vacuum', '200,000', false);
t('Solitude', 'garcia marquez', true); t('Solitude', 'Borges', false);
t('Crime and Punishment', 'dostoyevsky', true); t('Crime and Punishment', 'Tolstoy', false);
t("Plato's teacher", 'Socrates', true); t("Plato's teacher", 'Plato', false);
t('Republic', 'Plato', true); t('Republic', 'Aristotle', false);
t('Nicomachean', 'aristotle', true); t('Zeno of Citium', 'the stoics', true); t('Zeno of Citium', 'Epicureanism', false);
t('flourishing', 'eudaimonia', true); t('flourishing', 'you daimonia', true);
t('carpe diem', 'seize the day', true); t('carpe diem', 'enjoy life', false);
t('Guggenheim', 'Frank Lloyd Wright', true); t('Guggenheim', 'Frank Gehry', false);
t('capital of Australia', 'Canberra', true); t('capital of Australia', 'Sydney', false);
t('capital of Turkey', 'ankara', true); t('capital of Turkey', 'Istanbul', false);
t('circumnavigation', 'Magellan', true); t('circumnavigation', 'Elcano', true); t('circumnavigation', 'Columbus', false);
t('MCM', 'nineteen hundred', true); t('MCM', '1900', true); t('MCM', '2100', false);
t('1 to 100', '5050', true); t('1 to 100', 'five thousand fifty', true);
t('Vesuvius', 'pompeii', true); t('Vesuvius', 'pompei', true); t('Vesuvius', 'Rome', false);

// Jeopardy strictness: typos and small mispronunciations pass, missing words fail.
t('Paradise Lost', 'paradise', false); t('Paradise Lost', 'Milton', true); t('Paradise Lost', 'jon milton', true);
t('Persistence of Memory', 'Dali', true); t('Persistence of Memory', 'salvador dahli', true);
t('Guggenheim', 'Frank Wright', false); t('Guggenheim', 'Wright', false); t('Guggenheim', 'frank loyd wright', true);
t('Magic Flute', 'Mozart', true); t('Magic Flute', 'amadeus', false);
t('general theory', 'who is albert einstein', true);
t('1919 treaty', 'treaty of versailles', true); t('1919 treaty', 'treaty versailles', true); t('1919 treaty', 'the treaty', false); t('1919 treaty', 'versales', true);
t('Moby-Dick', 'ishmael', true); t('Moby-Dick', 'ismael', true);
t('Suleiman', 'Ottoman', true); t('Suleiman', 'Roman', false); t('Suleiman', 'Ottoman Empire', true);
t('carpe diem', 'seize', false); t('carpe diem', 'seize the day', true);
t('Leviathan', 'thomas hobbs', true); t('Leviathan', 'thomas', false);
t('Bastille', 'seventeen eighty nine', true); t('Bastille', '1798', false);
t('Machu Picchu', 'the incas', true); t('Machu Picchu', 'aztec', false);
t('dodecagon have', '12', true); t('dodecagon have', '11', false);
t('Vesuvius', 'pompeii and herculaneum', true);
t('a priori', 'before', false); t('a priori', 'before experience', true);
t('each virtue is a mean', 'two vices', true); t('each virtue is a mean', 'vices', true); t('each virtue is a mean', 'two virtues', false);
t('abundant gas', 'oxygen or nitrogen', false); t('abundant gas', 'nitrogen gas', true);
console.log('commands', V.command(['say that again']), V.command(['skip']), V.command(["i don't know"]), V.command(['Mars']));
console.log('ratings', V.rating(['easy']), V.rating(['again']), V.rating(['okay']), V.rating(['mars']));
console.log(`${pass} passed, ${failN} failed`);
process.exit(failN ? 1 : 0);
