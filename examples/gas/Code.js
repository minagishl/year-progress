/**
 * Posts the progress of the current year (Asia/Tokyo) to Slack.
 *
 * Script Properties:
 *   CDN_BASE_URL                e.g. the URL of your deployed Worker
 *   SLACK_WORKFLOW_WEBHOOK_URL  Workflow Builder webhook (optional)
 *   SLACK_INCOMING_WEBHOOK_URL  Incoming Webhook (optional)
 * Set at least one webhook URL. Run `setupDailyTrigger` once to schedule.
 */
const TIME_ZONE = 'Asia/Tokyo';
const DESIGN_VERSION = 'v1';
const HANDLER = 'postYearProgress';

function getYearProgress(now) {
  const year = Number(Utilities.formatDate(now, TIME_ZONE, 'yyyy'));
  // Japan has no daylight saving time, so the offset is always +09:00.
  const start = Date.parse(`${year}-01-01T00:00:00+09:00`);
  const end = Date.parse(`${year + 1}-01-01T00:00:00+09:00`);
  // Multiply before dividing so that exact percentages are not rounded down.
  const progress = Math.floor(((now.getTime() - start) * 100) / (end - start));
  return { year, progress };
}

function buildImageUrl(baseUrl, year, progress) {
  if (!/^https:\/\/[^\s?#]+$/.test(baseUrl || '')) {
    throw new Error('CDN_BASE_URL must be an https URL without a query');
  }
  const base = baseUrl.replace(/\/+$/, '');
  return `${base}/${DESIGN_VERSION}/${year}/${progress}.png`;
}

function buildTitle(year, progress) {
  return `${year} is ${progress}% complete.`;
}

function buildWorkflowPayload(year, progress, imageUrl) {
  return {
    year: String(year),
    progress: String(progress),
    image_url: imageUrl,
  };
}

function buildIncomingPayload(year, progress, imageUrl) {
  const title = buildTitle(year, progress);
  return {
    text: title,
    blocks: [{ type: 'image', image_url: imageUrl, alt_text: title }],
  };
}

// Error messages never include the webhook URL, which is a secret.
function postJson(label, url, payload) {
  let response;
  try {
    response = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
    });
  } catch (error) {
    const reason = String(error.message || error)
      .split(url)
      .join('[webhook]');
    throw new Error(`${label}: request failed: ${reason}`);
  }
  const status = response.getResponseCode();
  if (status < 200 || status >= 300) {
    const body = response.getContentText().slice(0, 200);
    throw new Error(`${label}: HTTP ${status} ${body}`);
  }
}

function postYearProgress() {
  const properties = PropertiesService.getScriptProperties();
  const targets = [
    ['SLACK_WORKFLOW_WEBHOOK_URL', buildWorkflowPayload],
    ['SLACK_INCOMING_WEBHOOK_URL', buildIncomingPayload],
  ]
    .map(([name, build]) => ({
      name,
      build,
      url: properties.getProperty(name),
    }))
    .filter((target) => target.url);
  if (targets.length === 0) {
    throw new Error('No Slack webhook URL is set in Script Properties');
  }

  const { year, progress } = getYearProgress(new Date());
  const imageUrl = buildImageUrl(
    properties.getProperty('CDN_BASE_URL'),
    year,
    progress,
  );

  // One failing webhook must not keep the other from being posted to.
  const errors = [];
  for (const { name, build, url } of targets) {
    try {
      postJson(name, url, build(year, progress, imageUrl));
    } catch (error) {
      console.error(error.message);
      errors.push(error.message);
    }
  }
  // Failing the execution makes Apps Script report it. The daily trigger stays.
  if (errors.length > 0) {
    throw new Error(errors.join('\n'));
  }
}

/** Creates or replaces the daily trigger. Other triggers are left untouched. */
function setupDailyTrigger() {
  const previous = ScriptApp.getProjectTriggers().filter(
    (trigger) => trigger.getHandlerFunction() === HANDLER,
  );
  // Create first: if this fails, the previous trigger keeps working.
  ScriptApp.newTrigger(HANDLER)
    .timeBased()
    .everyDays(1)
    .atHour(9)
    .nearMinute(0)
    .inTimezone(TIME_ZONE)
    .create();
  for (const trigger of previous) {
    ScriptApp.deleteTrigger(trigger);
  }
}
