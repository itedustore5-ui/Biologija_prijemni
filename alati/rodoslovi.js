// Crta četiri rodoslova iz knjige kao SVG: node rodoslovi.js <izlazni folder>
const fs = require('fs'), path = require('path');
const out = process.argv[2], R = 13;
fs.mkdirSync(out, { recursive: true });
function draw(name, w, h, people, lines, opis) {
  const L = lines.map(l => `<path d="M${l.map(p => p.join(' ')).join('L')}"/>`).join('');
  const O = people.map(([t, x, y]) => {
    const f = t[0] === 'F' ? ' fill="currentColor"' : ' class="prazno"';
    return t.endsWith('m') ? `<rect x="${x - R}" y="${y - R}" width="${2 * R}" height="${2 * R}"${f}/>` : `<circle cx="${x}" cy="${y}" r="${R}"${f}/>`;
  }).join('');
  fs.writeFileSync(path.join(out, name), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${Math.round(w * 1.15)}" height="${Math.round(h * 1.15)}" role="img" aria-label="${opis}" fill="none" stroke="currentColor" stroke-width="2">${L}${O}</svg>\n`);
}
// par: roditelji na x1, x2 u redu y; deca na xs u redu yd; ys = visina linije braće i sestara
function par(x1, x2, y, drop, xs, ys, yd) {
  const l = [[[x1, y], [x2, y]]];
  if (xs.length === 1) l.push([[drop, y], [drop, yd]]);
  else { l.push([[drop, y], [drop, ys]]); l.push([[xs[0], ys], [xs[xs.length - 1], ys]]); xs.forEach(x => l.push([[x, ys], [x, yd]])); }
  return l;
}
draw('3-178.svg', 500, 281,
  [['m', 256, 22], ['Fz', 338, 22], ['m', 124, 101], ['z', 205, 101], ['m', 393, 101], ['z', 477, 101],
   ['z', 74, 180], ['m', 166, 180], ['m', 288, 180], ['z', 396, 180], ['z', 484, 180],
   ['z', 22, 259], ['Fm', 75, 259], ['m', 128, 259], ['Fz', 181, 259], ['Fz', 236, 259], ['z', 298, 259], ['m', 396, 259]],
  [].concat(par(256, 338, 22, 298, [205, 393], 76, 101), par(124, 205, 101, 166, [166], 0, 180), par(393, 477, 101, 437, [396, 484], 146, 180),
    par(74, 166, 180, 114, [22, 75, 128, 181, 236], 230, 259), par(288, 396, 180, 342, [298, 396], 230, 259)),
  'Родослов: четири генерације, попуњени симболи означавају особе са праћеним својством');
draw('3-180.svg', 252, 152,
  [['m', 84, 20], ['z', 164, 20], ['m', 18, 76], ['z', 98, 76], ['Fz', 154, 76], ['m', 234, 76],
   ['Fz', 18, 132], ['z', 58, 132], ['m', 98, 132], ['z', 168, 132], ['z', 222, 132]],
  [].concat(par(84, 164, 20, 124, [98, 154], 48, 76), par(18, 98, 76, 58, [18, 58, 98], 104, 132), par(154, 234, 76, 194, [168, 222], 104, 132)),
  'Родослов: три генерације, попуњени симболи означавају особе са праћеним својством');
draw('3-181.svg', 312, 100,
  [['z', 46, 20], ['Fm', 110, 20], ['m', 20, 80], ['z', 78, 80], ['z', 140, 80], ['m', 188, 80], ['z', 202, 20], ['Fm', 266, 20], ['z', 234, 80], ['m', 290, 80]],
  [].concat(par(46, 110, 20, 78, [20, 78, 140], 50, 80), par(202, 266, 20, 234, [188, 234, 290], 50, 80), [[[140, 80], [188, 80]]]),
  'Родослов: две породице, оба оца у првој генерацији су далтонисти, а ћерка из прве и син из друге породице су у браку');
draw('3-183.svg', 200, 96,
  [['Fm', 32, 20], ['z', 110, 20], ['Fm', 20, 76], ['z', 60, 76], ['m', 100, 76], ['z', 140, 76], ['Fz', 180, 76]],
  par(32, 110, 20, 71, [20, 60, 100, 140, 180], 48, 76),
  'Родослов: отац има својство, мајка нема; од петоро деце својство имају један син и једна ћерка');
