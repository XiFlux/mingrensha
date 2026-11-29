// A release pins the entire encrypted tree by the digest of its manifest.
// Proxy URL convention follows Snow_RC's update_mirrors.rs.
function artSources(version) {
  const repo = 'XiFlux/mingrensha';
  const tag = 'art-' + version;
  const upstream = 'https://github.com/' + repo + '/raw/refs/tags/' + tag + '/';
  const proxies = ['ghfast.top', 'gh-proxy.com', 'ghproxy.net', 'cdn.gh-proxy.com'];
  return [
    {name: 'GitHub Raw', base: 'https://raw.githubusercontent.com/' + repo + '/' + tag + '/'},
    {name: 'jsDelivr', base: 'https://cdn.jsdelivr.net/gh/' + repo + '@' + tag + '/'},
    ...proxies.map(host => ({name: host, base: 'https://' + host + '/' + upstream})),
  ];
}
