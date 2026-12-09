var CACHE="ascevo-v202";
var ASSETS=["./","./index.html","./manifest.json","./icon-192.png","./icon-512.png","./apple-touch-icon.png","./favicon-64.png","./three.module.min.js","./ec3d-loader.js","./jsm/postprocessing/EffectComposer.js","./jsm/postprocessing/RenderPass.js","./jsm/postprocessing/UnrealBloomPass.js","./jsm/postprocessing/OutputPass.js","./jsm/postprocessing/Pass.js","./jsm/postprocessing/ShaderPass.js","./jsm/postprocessing/MaskPass.js","./jsm/shaders/CopyShader.js","./jsm/shaders/LuminosityHighPassShader.js","./jsm/shaders/OutputShader.js"];
self.addEventListener("install",function(e){
 self.skipWaiting();
 e.waitUntil(caches.open(CACHE).then(function(c){return c.addAll(ASSETS)}).catch(function(){}));
});
self.addEventListener("activate",function(e){
 e.waitUntil(
  caches.keys().then(function(keys){
   return Promise.all(keys.filter(function(k){return k!==CACHE}).map(function(k){return caches.delete(k)}))
  }).then(function(){return self.clients.claim()})
 );
});
self.addEventListener("fetch",function(e){
 if(e.request.method!=="GET")return;
 var isNav=e.request.mode==="navigate"||e.request.destination==="document";
 if(isNav){
  e.respondWith(
   fetch(e.request).then(function(res){
    caches.open(CACHE).then(function(c){c.put(e.request,res.clone())});
    return res
   }).catch(function(){
    return caches.match(e.request).then(function(r){return r||caches.match("./index.html")})
   })
  );
 }else{
  e.respondWith(
   fetch(e.request).then(function(res){
    caches.open(CACHE).then(function(c){c.put(e.request,res.clone())});
    return res
   }).catch(function(){
    return caches.match(e.request)
   })
  );
 }
});
