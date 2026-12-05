const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const handlers = require('../src/platform-handlers.js');

// Characters that would break the injected source if the message were not
// escaped: quotes, backticks, template placeholders, a closing script tag
// and a line separator.
const HOSTILE_MESSAGE = '"q" \'s\' `bt` ${x} </script>   줄바꿈\n끝';

for (const [name, send] of Object.entries(handlers)) {
  test(`${name} injects a script that compiles`, async () => {
    let source = null;
    const webContents = { executeJavaScript: async s => { source = s; } };

    await send(webContents, HOSTILE_MESSAGE);

    assert.doesNotThrow(() => new vm.Script(source));
    assert.ok(source.includes(JSON.stringify(HOSTILE_MESSAGE)));
  });
}
