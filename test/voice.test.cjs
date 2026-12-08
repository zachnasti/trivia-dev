// Run: node test/voice.test.cjs  (checks spoken-answer matching against the starter deck)
const V = require('../public/voice.js');
const deck = require('../public/starter.json');
const q = id => { const x = deck.find(d => d.id === id); return { ...x, opts: x.type === 'mc' ? [x.a, ...x.wrong] : x.type === 'tf' ? ['True', 'False'] : null } };
let pass = 0, failN = 0;
function t(id, said, want, unclear = false) {
  const r = V.match(q(id), Array.isArray(said) ? said : [said]);
  const okv = unclear ? !!r.unclear : (r.ok === want && !r.unclear);
  okv ? pass++ : (failN++, console.log('FAIL', id, JSON.stringify(said), '->', JSON.stringify(r), 'wanted', unclear ? 'unclear' : want));
}
t('s053', 'mars', true); t('s053', 'is it Mars', true); t('s053', 'Venus', false); t('s053', 'a', true); t('s053', 'option B', false); t('s053', 'bee', false);
t('s053', 'the first one', true); t('s053', 'banana', null, true);
t('s002', 'true', true); t('s002', "that's false", false); t('s030', 'false', true); t('s030', 'not true', true); t('s030', 'yes', false);
t('s009', 'gravity', true); t('s009', 'it is gravity', true); t('s009', 'magnetism', false); t('s009', 'gravitee', true);
t('s025', 'Tokyo', true); t('s025', 'Kyoto', false); t('s025', 'tokio', true);
t('s033', 'berlin', true); t('s071', 'mice', true); t('s071', 'mouses', false); t('s067', 'modern', true);
t('s028', 'nineteen sixty nine', true); t('s028', '1969', true); t('s028', '1959', false);
t('s070', 'one thousand four hundred forty', true); t('s070', 'fourteen forty', true); t('s070', '1,440', true); t('s070', '1240', false);
t('s012', 'three hundred thousand', true); t('s005', 'two hundred and six', true); t('s005', 'two hundred six', true);
t('s072', 'three point one four', true); t('s072', '3.14', true); t('s072', '3.41', false);
t('s083', 'Shakespeare', true); t('s083', 'William Shakespeare', true); t('s083', 'Dickens', false);
t('s018', 'China', true); t('s018', 'Tibet', true); t('s018', 'India', false);
t('s077', 'da vinci', true); t('s077', 'Leonardo', true); t('s085', 'Vermeer', true); t('s085', 'Rembrandt', false);
t('s066', 'fifty six', true); t('s066', '56', true); t('s066', 'sixty three', false);
t('s040', 'eight', true); t('s040', ['8 legs'], true); t('s017', 'seven', true);
t('s024', 'India', true); t('s024', 'China', false); t('s060', 'Gagarin', true); t('s060', 'yuri gagarin', true);
t('s082', 'red yellow and blue', true); t('s082', 'red green blue', false);
t('s061', '365 days', true); t('s036', 'the first airplane flight', true);
console.log('commands', V.command(['say that again']), V.command(['skip']), V.command(['Mars']));
console.log('ratings', V.rating(['easy']), V.rating(['again']), V.rating(['okay']), V.rating(['mars']));
console.log(`${pass} passed, ${failN} failed`);
process.exit(failN ? 1 : 0);
