// Family-only question sets (our trips and the places we went). They hold personal travel details,
// so they live in private/packs (not public/) and are only served here, behind the zhome sign-in check in functions/_middleware.js.
//   GET /api/packs       -> index of the sets
//   GET /api/packs/<id>  -> one set
import index from '../../../private/packs/index.json';
import trips from '../../../private/packs/my-trips.json';
import places from '../../../private/packs/my-places.json';

const PACKS = { [trips.id]: trips, [places.id]: places };
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export function onRequestGet({ params }) {
  const [id] = params.path || [];
  if (!id) return json(index);
  return PACKS[id] ? json(PACKS[id]) : json({ error: 'No such set' }, 404);
}
