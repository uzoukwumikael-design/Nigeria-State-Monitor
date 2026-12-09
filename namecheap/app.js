// Start file for Namecheap's "Setup Node.js App" (cPanel). It sits next to server.js in the app folder.
// It only prepares the environment and then starts the self-contained server that `next build` produced.
process.env.NODE_ENV = "production";
// The host sets HOSTNAME to the machine's name, which would make the server listen on the wrong address.
process.env.HOSTNAME = "0.0.0.0";
process.chdir(__dirname);
require("./server.js");
