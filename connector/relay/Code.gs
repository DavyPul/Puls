// Optional helper for when Garmin refuses the data centre of your server.
// Runs in your own Google account: script.google.com, New project, paste this,
// set RELAY_SECRET under Project Settings > Script properties, then
// Deploy > New deployment > Web app (execute as you, access: anyone).
// Give the server its address as GARMIN_RELAY_URL and the same secret as
// GARMIN_RELAY_SECRET. The script stores nothing.
function doPost(e) {
  var secret = PropertiesService.getScriptProperties().getProperty('RELAY_SECRET')
  var input = {}
  try { input = JSON.parse(e.postData.contents) } catch (err) {}
  if (!secret || input.secret !== secret || typeof input.key !== 'string') return answer({ status: 403 })
  var res = UrlFetchApp.fetch('https://personal.connectapi.garmin.com/personalapitoken-service/personal-api/personal-api-key/token', {
    method: 'post', headers: { Authorization: 'ApiKey ' + input.key }, muteHttpExceptions: true, followRedirects: false,
  })
  var status = res.getResponseCode()
  if (status !== 200) {
    var pause
    try { pause = JSON.parse(res.getContentText()).retryInSeconds } catch (err) {}
    return answer({ status: status, retryInSeconds: pause })
  }
  return answer({ status: 200, token: res.getContentText().trim().replace(/^"|"$/g, '') })
}
function answer(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON)
}
