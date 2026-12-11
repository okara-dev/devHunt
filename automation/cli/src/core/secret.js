export function promptSecret(label = 'Secret (input hidden): ') {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
    return Promise.reject(new Error('Secret entry requires an interactive terminal.'));
  }

  return new Promise((resolve, reject) => {
    const input = process.stdin;
    const bytes = [];
    let finished = false;

    const finish = (error) => {
      if (finished) {
        return;
      }
      finished = true;
      input.removeListener('data', onData);
      input.setRawMode(false);
      input.pause();
      process.stdout.write('\n');
      if (error) {
        reject(error);
      } else {
        resolve(Buffer.from(bytes).toString('utf8'));
      }
    };

    const onData = (chunk) => {
      for (const byte of chunk) {
        if (byte === 3) {
          finish(new Error('Secret entry cancelled.'));
          return;
        }
        if (byte === 13 || byte === 10) {
          finish();
          return;
        }
        if (byte === 8 || byte === 127) {
          bytes.pop();
          while (bytes.length > 0 && (bytes[bytes.length - 1] & 0xc0) === 0x80) {
            bytes.pop();
          }
        } else {
          bytes.push(byte);
        }
      }
    };

    process.stdout.write(label);
    input.setRawMode(true);
    input.resume();
    input.on('data', onData);
  });
}
