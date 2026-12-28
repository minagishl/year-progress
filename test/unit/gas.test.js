import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const source = readFileSync(
  new URL('../../examples/gas/Code.js', import.meta.url),
  'utf8',
);

// Runs the script with stand-ins for the Apps Script services it uses.
function load({ now, properties = {}, respond = () => 200, triggers = [] }) {
  const requests = [];
  const projectTriggers = [...triggers];
  class FakeDate extends Date {
    constructor(...args) {
      super(...(args.length ? args : [now]));
    }
  }
  const builder = (handler, settings) =>
    new Proxy(
      {},
      {
        get: (_, method) =>
          method === 'create'
            ? () => projectTriggers.push({ handler, settings })
            : (...args) => {
                settings[method] = args;
                return builder(handler, settings);
              },
      },
    );
  const context = vm.createContext({
    Date: FakeDate,
    console: { error() {} },
    Utilities: {
      formatDate: (date, timeZone, format) => {
        assert.equal(format, 'yyyy');
        return new Intl.DateTimeFormat('en', {
          timeZone,
          year: 'numeric',
        }).format(date);
      },
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (name) => properties[name] ?? null,
      }),
    },
    UrlFetchApp: {
      fetch(url, options) {
        requests.push({ url, ...options });
        const status = respond(url);
        return {
          getResponseCode: () => status,
          getContentText: () => 'invalid_payload',
        };
      },
    },
    ScriptApp: {
      getProjectTriggers: () =>
        projectTriggers.map((t) => ({
          getHandlerFunction: () => t.handler,
          source: t,
        })),
      deleteTrigger: (t) =>
        projectTriggers.splice(projectTriggers.indexOf(t.source), 1),
      newTrigger: (handler) => builder(handler, {}),
    },
  });
  vm.runInContext(source, context);
  return { gas: context, requests, triggers: projectTriggers };
}

function progressAt(iso) {
  const { gas } = load({ now: iso });
  return { ...gas.getYearProgress(new Date(iso)) };
}

test('progress in common and leap years', () => {
  const cases = [
    ['2027-01-01T00:00:00+09:00', 2027, 0],
    ['2027-07-02T11:59:59+09:00', 2027, 49],
    ['2027-07-02T12:00:00+09:00', 2027, 50],
    ['2028-07-01T23:59:59+09:00', 2028, 49],
    ['2028-07-02T00:00:00+09:00', 2028, 50],
    ['2028-02-29T09:00:00+09:00', 2028, 16],
    ['2028-12-31T23:59:59+09:00', 2028, 99],
  ];
  for (const [iso, year, progress] of cases) {
    assert.deepEqual(progressAt(iso), { year, progress }, iso);
  }
});

test('the year changes at midnight in Japan', () => {
  assert.deepEqual(progressAt('2026-12-31T14:59:59.999Z'), {
    year: 2026,
    progress: 99,
  });
  assert.deepEqual(progressAt('2026-12-31T15:00:00Z'), {
    year: 2027,
    progress: 0,
  });
});

const now = '2027-07-02T12:00:00+09:00';
const properties = {
  CDN_BASE_URL: 'https://cdn.example.com/',
  SLACK_WORKFLOW_WEBHOOK_URL: 'https://hooks.example.com/workflow',
  SLACK_INCOMING_WEBHOOK_URL: 'https://hooks.example.com/incoming',
};
const imageUrl = 'https://cdn.example.com/v1/2027/50.png';

test('webhook payloads', () => {
  const { gas, requests } = load({ now, properties });
  gas.postYearProgress();
  const [workflow, incoming] = requests.map((r) => JSON.parse(r.payload));
  assert.deepEqual(workflow, {
    year: '2027',
    progress: '50',
    image_url: imageUrl,
  });
  assert.deepEqual(incoming, {
    text: '2027 is 50% complete.',
    blocks: [
      {
        type: 'image',
        image_url: imageUrl,
        alt_text: '2027 is 50% complete.',
      },
    ],
  });
  for (const request of requests) {
    assert.equal(request.method, 'post');
    assert.equal(request.contentType, 'application/json');
  }
});

test('HTTP errors are reported without the URL, after trying every webhook', () => {
  const { gas, requests } = load({ now, properties, respond: () => 500 });
  assert.throws(
    () => gas.postYearProgress(),
    (error) =>
      error.message.includes('HTTP 500') &&
      !error.message.includes('hooks.example.com'),
  );
  assert.equal(requests.length, 2);
});

test('network errors do not leak the URL', () => {
  const { gas } = load({
    now,
    properties,
    respond: (url) => {
      throw new Error(`DNS error: ${url}`);
    },
  });
  assert.throws(
    () => gas.postYearProgress(),
    (error) => !error.message.includes('hooks.example.com'),
  );
});

test('missing or invalid configuration', () => {
  assert.throws(() => load({ now }).gas.postYearProgress(), /webhook/);
  for (const CDN_BASE_URL of [undefined, 'http://cdn.example.com']) {
    const { gas, requests } = load({
      now,
      properties: { ...properties, CDN_BASE_URL },
    });
    assert.throws(() => gas.postYearProgress(), /CDN_BASE_URL/);
    assert.equal(requests.length, 0);
  }
});

test('setting up the trigger keeps unrelated triggers', () => {
  const { gas, triggers } = load({
    now,
    triggers: [{ handler: 'somethingElse' }, { handler: 'postYearProgress' }],
  });
  gas.setupDailyTrigger();
  gas.setupDailyTrigger();
  assert.deepEqual(
    triggers.map((t) => t.handler),
    ['somethingElse', 'postYearProgress'],
  );
  assert.deepEqual([...triggers[1].settings.atHour], [9]);
  assert.deepEqual([...triggers[1].settings.inTimezone], ['Asia/Tokyo']);
});
