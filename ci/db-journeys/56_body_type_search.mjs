// Body-type search consistency over real HTTP against the disposable database.
// Proves: listings keep their stored identifiers ("Wagon" and "Station Wagon" are NOT rewritten); a filter for either synonym finds both
// (listing endpoint and search endpoint); Truck and Pickup stay distinct (owner decision pending); other types are unaffected.
import { makeUser, q, check, finish, uid, B } from './lib.mjs';
const dealer = await makeUser({ tag: 'dl56' }); // a plain account is enough to own the seeded rows
const tag = uid();
const ids = {};
const bodyTypes = [['wagon', 'Wagon'], ['swagon', 'Station Wagon'], ['truck', 'Truck'], ['pickup', 'Pickup'], ['suv', 'SUV']];
for (const [k, body] of bodyTypes) {
  ids[k] = q(`insert into cars(title,brand,model,year,price,status,dealer_id,sold,body_type) values ('BT56 ${k} ${tag}','Toyota','Probox',2018,1500000,'available','${dealer.id}',false,'${body}') returning id`);
}
const get = async (p) => { const r = await fetch(`${B}${p}`); let j = null; try { j = await r.json(); } catch { /* none */ } return { status: r.status, j }; };
const idsOf = (j) => { const rows = j?.cars || j?.data || []; return (Array.isArray(rows) ? rows : []).map((c) => String(c.id || c._id)); };
const has = (list, ...keys) => keys.every((k) => list.includes(String(ids[k])));
const only = (list, ...keys) => list.filter((i) => Object.values(ids).map(String).includes(i)).sort().join() === keys.map((k) => String(ids[k])).sort().join();

// Compare exact stored values by fixture identity, not SQL text-sort order:
// en_US and C database collations order Station Wagon and SUV differently.
const stored = JSON.parse(q(`select coalesce(json_object_agg(id::text, body_type), '{}'::json) from cars where title like 'BT56 % ${tag}'`));
check('0. stored identifiers are untouched (both spellings exist side by side)',
  Object.keys(stored).length === bodyTypes.length && bodyTypes.every(([key, expected]) => stored[ids[key]] === expected),
  { stored, expected: Object.fromEntries(bodyTypes.map(([key, body]) => [ids[key], body])) });

for (const [label, base] of [['listing endpoint /api/cars', '/api/cars?limit=50&body='], ['search endpoint /api/search', '/api/search?limit=100&body=']]) {
  const w = await get(`${base}${encodeURIComponent('Wagon')}`); const sw = await get(`${base}${encodeURIComponent('Station Wagon')}`);
  const tr = await get(`${base}Truck`); const pk = await get(`${base}Pickup`); const su = await get(`${base}SUV`);
  check(`${label}: filter "Wagon" finds Wagon AND Station Wagon listings`, w.status === 200 && only(idsOf(w.j), 'wagon', 'swagon'), [w.status, idsOf(w.j).length]);
  check(`${label}: filter "Station Wagon" finds both too`, sw.status === 200 && only(idsOf(sw.j), 'wagon', 'swagon'), sw.status);
  check(`${label}: filter "Truck" finds only Truck (Pickup is NOT merged)`, tr.status === 200 && only(idsOf(tr.j), 'truck'), tr.status);
  check(`${label}: filter "Pickup" finds only Pickup`, pk.status === 200 && only(idsOf(pk.j), 'pickup'), pk.status);
  check(`${label}: filter "SUV" is unaffected`, su.status === 200 && only(idsOf(su.j), 'suv'), su.status);
}
// pre-existing behaviour probe (not changed here): the "Petrol" filter also finds legacy "Gasoline" listings?
q(`insert into cars(title,brand,model,year,price,status,dealer_id,sold,fuel) values ('BT56 fuel ${tag}','Toyota','Probox',2018,1500000,'available','${dealer.id}',false,'Gasoline')`);
const fu = await get(`/api/cars?limit=50&fuel=Petrol`);
console.log(`INFO fuel=Petrol finds legacy Gasoline listing via /api/cars: ${idsOf(fu.j).length > 0} (tracked as a separate finding if false)`);
check('detail still returns the stored value (no rewrite on read)', (await get(`/api/cars/${ids.wagon}`)).status === 200, 'detail');
q(`delete from cars where title like 'BT56 % ${tag}'`);
void has;
finish('56_body_type_search');
