// SERVER - lan-beacon.js: lets 3DS (and other) clients on the same Wi-Fi FIND this server. It answers a UDP "WDB?" on port 47777 with "WDB!<http port> <name>".
// Started from js/server/server.js (one line, see 3ds/README.md), or on its own:  node js/server/lan-beacon.js 8080
const dgram = require('dgram'), os = require('os');
const LAN_PORT = 47777;
function startBeacon(httpPort, name = os.hostname()) {
    const s = dgram.createSocket({ type: 'udp4', reuseAddr: true }), tag = String(name).replace(/[^\w-]/g, '').slice(0, 20) || 'server';
    s.on('error', e => { console.log('LAN discovery is off (' + e.code + ')'); try { s.close(); } catch (_) {} });
    s.on('message', (m, from) => { if (String(m).trim() === 'WDB?') s.send(`WDB!${httpPort} ${tag}`, from.port, from.address); });
    s.bind(LAN_PORT, () => { try { s.setBroadcast(true); } catch (_) {} console.log(`LAN discovery on UDP ${LAN_PORT}: 3DS clients on this Wi-Fi can find "${tag}"`); });
    return s;
}
module.exports = { startBeacon, LAN_PORT };
if (require.main === module)
    startBeacon(+(process.argv[2] || process.env.PORT || 8080));
