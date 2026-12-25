// Opens the probe page with the given command (its last argument becomes the URL) and saves what the page sends
const { spawn } = require('child_process'), http = require('http'), fs = require('fs');
const [out, command, ...args] = process.argv.slice(2);
const server = spawn(process.execPath, ['tools/serve.js'], { stdio: 'ignore' });
const end = (code) => { server.kill(); process.exit(code); };
http.createServer((request, response) => {
  let body = '';
  request.on('data', (chunk) => { body += chunk; }).on('end', () => {
    response.end();
    if (request.method !== 'POST') return;
    fs.writeFileSync(out, body);
    console.log(`${body.length} characters`);
    end(0);
  });
}).listen(8199, 'localhost');
setTimeout(() => spawn(command, [...args, 'http://localhost:8124/tests/probe/index.html?report=http://localhost:8199/' + (process.env.PROBE || '')], { stdio: 'inherit' }), 3000);
setTimeout(() => { console.log('no result'); end(1); }, 240000);
