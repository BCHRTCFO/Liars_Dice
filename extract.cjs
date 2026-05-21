const fs = require('fs');
const html = fs.readFileSync('origin.html', 'utf8');
const scriptStart = html.lastIndexOf('<script>');
const scriptEnd = html.indexOf('</script>', scriptStart + 1);
let script = html.substring(scriptStart + 8, scriptEnd);
fs.writeFileSync('src/game/localGameController.js', script);
