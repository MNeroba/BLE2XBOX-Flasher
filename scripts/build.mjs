import {build} from "esbuild";
import {mkdir,cp,rm,writeFile} from "node:fs/promises";
await rm("dist",{recursive:true,force:true});await mkdir("dist");
await cp("public","dist",{recursive:true});
await build({entryPoints:["src/app.js"],bundle:true,format:"esm",platform:"browser",target:"chrome120",outfile:"dist/app.js",legalComments:"linked",minify:true,loader:{".json":"json"}});
await writeFile("dist/.nojekyll","");
