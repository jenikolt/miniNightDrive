// Сколько ядра стоит музыка: node qa/music-cost.mjs [--n=4] [--tape=evening]. Время процессора, песни по одной.
import { album, core, perform } from '../tools/music/play.mjs';
const arg = (k, d) => process.argv.find(a => a.startsWith(`--${k}=`))?.split('=')[1] ?? d,
  m = await core();
for (const t of album(m, +arg('n', 4), 1, arg('tape', 'evening'))) {
  const a = process.cpuUsage();
  perform(m, t);
  const u = process.cpuUsage(a);
  console.log(`${t.title}: ${((u.user + u.system) / 1e4 / t.sec).toFixed(2)} % ядра`);
}
