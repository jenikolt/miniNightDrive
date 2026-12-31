// Звук в настоящем Chrome с живым контекстом: касание, пауза в фоне, «без звука», сбой загрузки, узлы за минуты езды.
// node qa/audio-live.mjs
import { open } from './audio-kit.mjs';
const ok = (name, v, note = '') => {
  console.log(v ? 'ok  ' : 'НЕТ ', name, note);
  if (!v) process.exitCode = 1;
};
await open(async p => {
  const r = await p.evaluate(async () => {
    const { ctx } = __drive,
      a = ctx.audio,
      nap = ms => new Promise(r => setTimeout(r, ms)),
      out = {},
      S = a.constructor;
    // до касания всё тихо и ничего не падает
    out.before = a.ac === null && a.beat().playing === false;
    a.play('click');
    a.setVolume('all', 0.8);
    a.tape('evening');
    a.unlock();
    await nap(400);
    out.run = a.ac.state;
    a.unlock();
    out.same = a.ac === a.ac;
    // вкладка скрыта → пауза; вернулась → продолжили
    const hide = v => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => v });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    // компьютер бывает занят: ждём нужного состояния до трёх секунд
    const till = async w => {
      for (let i = 0; i < 60 && a.ac.state !== w; i++) await nap(50);
    };
    hide(true);
    await till('suspended');
    out.hidden = a.ac.state;
    out.beatHidden = a.beat().playing;
    hide(false);
    await till('running');
    out.back = a.ac.state;
    // без звука: контекст спит, громкость вернули — проснулся
    a.setVolume('all', 0);
    for (let i = 0; i < 40; i++) a.update(1 / 30);
    await till('suspended');
    out.mute = a.ac.state;
    a.setVolume('all', 0.8);
    await till('running');
    out.loud = a.ac.state;
    // сбой загрузки: игра живёт, набор пробуют снова
    const B = a.bank.constructor,
      f = window.fetch;
    let tries = 0;
    window.fetch = (...x) => (/audio\//.test(String(x[0])) ? (tries++, Promise.reject(new Error('нет сети'))) : f(...x));
    const bad = new B(x => ctx.assets.url(x));
    for (let i = 0; i < 40; i++) (bad.update(1), i % 10 || (await nap(5)));
    out.tries = tries;
    out.badOne = bad.one('rainRoof') === null && bad.shot('knob') === null && !bad.ready;
    window.fetch = f;
    // час езды ускоренно: узлы живут только пока звучат
    let made = 0,
      cut = 0;
    const { createBufferSource } = BaseAudioContext.prototype,
      stop = AudioNode.prototype.disconnect;
    BaseAudioContext.prototype.createBufferSource = function () {
      made++;
      return createBufferSource.call(this);
    };
    AudioNode.prototype.disconnect = function () {
      if (this instanceof AudioBufferSourceNode) cut++;
      return stop.call(this);
    };
    const e = a.engine;
    let top = 0;
    for (let i = 0; i < 30 * 60; i++) {
      a.play(['signalTick', 'signalTock', 'cloth', 'wheelRub', 'shiftIn'][i % 5]);
      a.update(1 / 30);
      top = Math.max(top, e.voices.size);
    }
    await nap(1500);
    out.top = top;
    out.left = [...e.voices].filter(v => v.end < a.ac.currentTime).length;
    out.made = made;
    out.cut = cut;
    // цена вызова в кадре
    const t0 = performance.now();
    for (let i = 0; i < 6000; i++) a.update(1 / 60);
    out.js = (performance.now() - t0) / 6000;
    let bytes = 0;
    for (const c of a.bank.clips.values()) bytes += c.buf.length * c.buf.numberOfChannels * 4;
    out.mb = bytes / 1048576;
    out.log = a.log.length <= 400;
    a.play('keyOff');
    out.off = a.car.run === 0;
    a.play('keyOn');
    for (let i = 0; i < 60; i++) a.car.ignition(1 / 30, { ...ctx.car, mode: 'starting', speed: 0, rpm: 0.12 });
    out.on = a.car.run === 1;
    await a.ac.close();
    return out;
  });
  ok('до касания тихо, вызовы не падают', r.before);
  ok('касание включает звук', r.run === 'running', r.run);
  ok('в фоне пауза', r.hidden === 'suspended' && !r.beatHidden, r.hidden);
  ok('возврат продолжает', r.back === 'running', r.back);
  ok('громкость 0 усыпляет', r.mute === 'suspended', r.mute);
  ok('громкость вернулась — звук вернулся', r.loud === 'running', r.loud);
  ok('без сети игра молчит и пробует снова', r.badOne && r.tries >= 2, `попыток ${r.tries}`);
  ok('голосов не больше предела', r.top <= 20, `самое большее ${r.top}`);
  ok('отыгравшие узлы сняты', r.left === 0, `создано ${r.made}, снято ${r.cut}`);
  ok('ключ глушит и заводит мотор', r.off && r.on);
  ok('кадр дешёвый', r.js < 0.1, r.js.toFixed(4) + ' мс');
  ok('память записей', r.mb < 36, r.mb.toFixed(1) + ' МБ');
});
