const { getDefaultConfig } = require('expo/metro-config');

const { isDevApiProxyPath, proxyDevApiRequest } = require('./scripts/devApiProxy');

const config = getDefaultConfig(__dirname);

config.server = {
  ...config.server,
  enhanceMiddleware: (middleware) => {
    return (req, res, next) => {
      if (isDevApiProxyPath(req.url)) {
        proxyDevApiRequest(req, res);
        return;
      }
      return middleware(req, res, next);
    };
  },
};

module.exports = config;
