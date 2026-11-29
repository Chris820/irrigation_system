// Pings one tank's ultrasonic sensor and prints what happens on each ping, for
// checking the wiring. Safe to run while the server is running.
//   node scripts/sensor-test.js [tankId] [pings]     eg: node scripts/sensor-test.js tank1 10
import config from '../server/config.js'
import { PigpioClient } from '../server/pigpio.js'
import { MM_PER_US } from '../server/ultrasonic.js'

const [tankId = 'tank1', pings = '10'] = process.argv.slice(2)
const tank = config.tanks.find((t) => t.id === tankId)
if (!tank) {
  console.error(`No tank "${tankId}". Tanks: ${config.tanks.map((t) => t.id).join(', ')}`)
  process.exit(1)
}
const { trigger, echo, host: hostName } = tank.sensor
const host = new PigpioClient(config.gpioHosts[hostName])
const bit = 1 << echo
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

console.log(`${tank.name}: pigpiod on ${host.host}, trigger BCM ${trigger}, echo BCM ${echo}`)
await host.write(trigger, 0)
await host.setMode(echo, 'input')
console.log(`Echo pin is ${await host.read(echo) ? 'HIGH' : 'low'} at rest (should be low)`)

let edges = []
const close = await host.notify(bit, ({ tick, levels }) => edges.push({ tick, high: !!(levels & bit) }))

for (let i = 1; i <= Number(pings); i++) {
  edges = []
  await host.trigger(trigger, 10, 1)
  await sleep(300)
  const rise = edges.find((e) => e.high)
  const fall = rise && edges.find((e) => !e.high && e.tick !== rise.tick && edges.indexOf(e) > edges.indexOf(rise))
  let result
  if (!edges.length) result = 'no change on echo pin at all'
  else if (!fall) result = `echo went high but never came back low (${edges.length} edges)`
  else {
    const us = (fall.tick - rise.tick) >>> 0
    result = `echo ${us} us = ${Math.round(us * MM_PER_US)} mm (${edges.length} edges)`
  }
  console.log(`ping ${i}: ${result}`)
  await sleep(125)
}

await close()
await host.close()
