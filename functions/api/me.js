// Who is signed in (their zhome username). Behind the sign-in check in functions/_middleware.js.
export const onRequestGet = ({ data }) => new Response(JSON.stringify({ user: data.user || null }), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
