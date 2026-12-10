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
t('general theory', 'Einstein', true); t('general theory', 'albert einstien', true); t('general theory', 'Newton', false);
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

console.log('commands', V.command(['say that again']), V.command(['skip']), V.command(["i don't know"]), V.command(['Mars']));
console.log('ratings', V.rating(['easy']), V.rating(['again']), V.rating(['okay']), V.rating(['mars']));
console.log(`${pass} passed, ${failN} failed`);
process.exit(failN ? 1 : 0);
