import { createApp } from '../server.mjs';

// Importing this module never opens a listening port.
const server = createApp({ catalogueDownloadUrl: '/catalogue.pdf' });
export default server.listeners('request')[0];
