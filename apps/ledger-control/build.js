const fs=require('fs'),p=require('path');const d=__dirname;
const onyx=fs.readFileSync(p.join(d,'../../src/onyx.js'),'utf8').replace(/<\/script/gi,'<\\/script');
const out=fs.readFileSync(p.join(d,'head.html'),'utf8')+fs.readFileSync(p.join(d,'body.html'),'utf8')+'<script>/* ONYX language, used for config generation */\n'+onyx+'\n</script>\n<script>\n'+fs.readFileSync(p.join(d,'app.js'),'utf8').replace(/<\/script/gi,'<\\/script')+'\n</script>\n</body>\n</html>\n';
fs.writeFileSync(p.join(d,'index.html'),out);console.log(out.length);
