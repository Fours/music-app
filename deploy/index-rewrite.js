// CloudFront Function (cloudfront-js-2.0), on the distribution's viewer
// request. S3 behind OAC has no directory index, so this serves /privacy and
// /privacy/ from privacy/index.html (and the same for /support). Paths with a
// file extension, such as /assets/main-abc123.js, pass through unchanged.
// CloudFront calls handler by name.
// oxlint-disable-next-line no-unused-vars
function handler(event) {
  var request = event.request
  var uri = request.uri
  if (uri.endsWith('/')) {
    request.uri = uri + 'index.html'
  } else if (uri.split('/').pop().indexOf('.') === -1) {
    request.uri = uri + '/index.html'
  }
  return request
}
