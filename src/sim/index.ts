// Правила поездки: город, водитель, погода. Одно зерно и одни команды — одна ночь.
import type { Command, Sim, SimOptions } from './schema';
import { STEP } from './schema';
import { City } from './city';
import { Driver } from './driver';
import { Sky } from './weather';
export function createSim(o: SimOptions): Sim {
  const city = new City(o.seed, o.district);
  city.start(0, -60);
  const driver = new Driver(city, o.seed),
    weather = new Sky(o.seed, o.weather);
  let time = 0,
    wet = weather.rain > 0.12;
  return {
    seed: o.seed,
    city,
    car: driver.car,
    weather,
    get time() {
      return time;
    },
    command(c: Command) {
      if (c.do === 'turn') driver.wish(c.to);
      else if (c.do === 'stop') driver.stop();
      else driver.go();
    },
    step() {
      time += STEP;
      weather.step();
      if (weather.rain > 0.12 !== wet) driver.wipers((wet = !wet));
      driver.setRain(weather.rain);
      driver.step();
    },
  };
}
