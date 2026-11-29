/* SOSYA web köprüsü: APK'daki Android köprüsünün (window.Native) tarayıcı karşılığı.
   iPhone (Safari) ve Android (Chrome) için. Veriler sadece bu cihazda (localStorage) saklanır. */
(function(){
'use strict';
var KEY='sosya.data', HKEY='sosya.hist', LKEY='sosya.loc', PKEY='sosya.locok';
var UA=navigator.userAgent||'';
var IOS=/iPad|iPhone|iPod/.test(UA)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
function ls(k,v){ try{ if(v===undefined) return localStorage.getItem(k); localStorage.setItem(k,v); }catch(e){ return null; } }
function data(){ try{ return JSON.parse(ls(KEY)||'{}'); }catch(e){ return {}; } }
function hist(){ try{ return JSON.parse(ls(HKEY)||'[]'); }catch(e){ return []; } }
function addHist(type,d){ var h=hist(); h.unshift({type:type,d:d,t:Date.now()}); ls(HKEY,JSON.stringify(h.slice(0,50))); }
function fire(fn){ var a=[].slice.call(arguments,1); setTimeout(function(){ if(typeof window[fn]==='function') window[fn].apply(window,a); },0); }
function pad(n){ return ('0'+n).slice(-2); }
function hm(){ var d=new Date(); return pad(d.getHours())+':'+pad(d.getMinutes()); }
function go(url){ var a=document.createElement('a'); a.href=url; a.rel='noopener'; document.body.appendChild(a); a.click(); a.remove(); }

/* ---------- konum ---------- */
var loc=null; try{ loc=JSON.parse(ls(LKEY)||'null'); }catch(e){}
var locOk = ls(PKEY)==='1';
function addr(l,cb){
  fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=tr&zoom=18&lat='+l.lat+'&lon='+l.lng)
   .then(function(r){ return r.json(); }).then(function(j){
     var a=j&&j.address||{}, p=[];
     var road=a.road||a.pedestrian||a.footway; if(road) p.push(road+(a.house_number?' No:'+a.house_number:''));
     var q=a.neighbourhood||a.suburb||a.quarter; if(q) p.push(q);
     var c=a.town||a.city_district||a.county; if(c) p.push(c);
     var pr=a.province||a.city||a.state; if(pr&&pr!==c) p.push(pr);
     l.addr=p.join(', ')||(j&&j.display_name)||''; cb(l);
   }).catch(function(){ cb(l); });
}
function getLoc(cb, fast){
  if(!navigator.geolocation){ cb(loc); return; }
  var done=false;
  var t=setTimeout(function(){ if(!done){ done=true; cb(loc); } }, fast?9000:15000);
  navigator.geolocation.getCurrentPosition(function(p){
    locOk=true; ls(PKEY,'1');
    var l={lat:p.coords.latitude,lng:p.coords.longitude,acc:Math.round(p.coords.accuracy||0),t:Date.now()};
    l.link='https://maps.google.com/?q='+l.lat.toFixed(6)+','+l.lng.toFixed(6);
    var settle=function(x){ loc=x; ls(LKEY,JSON.stringify(x)); if(!done){ done=true; clearTimeout(t); cb(x); } };
    var w=setTimeout(function(){ settle(l); },2500); /* adres gecikirse koordinatla devam */
    addr(l,function(x){ clearTimeout(w); settle(x); loc=x; ls(LKEY,JSON.stringify(x)); });
  },function(e){
    if(e&&e.code===1){ locOk=false; ls(PKEY,'0'); }
    if(!done){ done=true; clearTimeout(t); cb(loc); }
  },{enableHighAccuracy:true,timeout:12000,maximumAge:20000});
}
if(navigator.permissions&&navigator.permissions.query){
  navigator.permissions.query({name:'geolocation'}).then(function(s){
    var set=function(){ var ok=s.state==='granted'; if(ok!==locOk){ locOk=ok; ls(PKEY,ok?'1':'0'); fire('onPerms'); } };
    set(); s.onchange=set;
  }).catch(function(){});
}

/* ---------- mesaj ---------- */
var battery=null;
if(navigator.getBattery) navigator.getBattery().then(function(b){ battery=b; }).catch(function(){});
var lastMsg='';
function buildMsg(l){
  var D=data(), p=D.profile||{};
  var name=(p.name||'').trim()||'Bu kişi';
  var m='🆘 BU BİR ACİL DURUM ÇAĞRISIDIR 🆘\n\n'+name+' şu anda acil yardıma ihtiyaç duyuyor.\n\n';
  m+='📍 Konum: '+(l?l.link+(l.addr?' ('+l.addr+')':''):'bulunamadı')+'\n';
  m+='🕐 Saat: '+hm()+'\n';
  if(p.blood) m+='🩸 Kan grubu: '+p.blood+'\n';
  if(battery) m+='🔋 Pil: %'+Math.round(battery.level*100)+'\n';
  m+='\n⚠️ Lütfen hemen ulaşmaya çalışın, ulaşamazsanız 112\'yi arayın.\n— SOSYA Acil Durum Sistemi';
  return m;
}
function numbers(){ return (data().contacts||[]).map(function(c){ return String(c.phone||'').replace(/[^\d+]/g,''); }).filter(Boolean); }
function smsUrl(nums, body){
  var b=encodeURIComponent(body);
  if(IOS) return nums.length>1 ? 'sms://open?addresses='+nums.join(',')+'&body='+b : 'sms:'+(nums[0]||'')+'&body='+b;
  return 'sms:'+nums.join(',')+'?body='+b;
}
function intl(p){ p=String(p||'').replace(/\D/g,''); if(/^0\d{10}$/.test(p)) return '9'+p; if(/^5\d{9}$/.test(p)) return '90'+p; return p; }

/* ---------- siren (WebAudio yerine döngülü WAV: iPhone sessiz modunda da çalar) ---------- */
var sirenEl=null, sirenState=false, unlocked=false, strobeT=0;
function sirenWav(){
  var sr=22050, sec=4, n=sr*sec, buf=new ArrayBuffer(44+n*2), v=new DataView(buf), i;
  function s(o,t){ for(var k=0;k<t.length;k++) v.setUint8(o+k,t.charCodeAt(k)); }
  s(0,'RIFF'); v.setUint32(4,36+n*2,true); s(8,'WAVE'); s(12,'fmt '); v.setUint32(16,16,true); v.setUint16(20,1,true); v.setUint16(22,1,true);
  v.setUint32(24,sr,true); v.setUint32(28,sr*2,true); v.setUint16(32,2,true); v.setUint16(34,16,true); s(36,'data'); v.setUint32(40,n*2,true);
  var ph=0;
  for(i=0;i<n;i++){
    var t=i/sr, cyc=(t%2)/2, f=650+800*(cyc<.5?cyc*2:2-cyc*2); /* 2 sn'de bir yükselip alçalan polis sireni */
    ph+=2*Math.PI*f/sr;
    var x=Math.sin(ph)*1.8+0.35*Math.sin(3*ph); x=Math.max(-1,Math.min(1,x));
    v.setInt16(44+i*2, x*30000, true);
  }
  return URL.createObjectURL(new Blob([buf],{type:'audio/wav'}));
}
function ensureSiren(){ if(!sirenEl){ sirenEl=new Audio(sirenWav()); sirenEl.loop=true; sirenEl.preload='auto'; sirenEl.setAttribute('playsinline',''); } return sirenEl; }
function unlock(){
  if(unlocked) return; unlocked=true;
  try{ if(navigator.audioSession) navigator.audioSession.type='playback'; }catch(e){}
  var a=ensureSiren(); a.muted=true;
  var p=a.play(); var back=function(){ if(!sirenState){ a.pause(); a.currentTime=0; } a.muted=false; };
  if(p&&p.then) p.then(back).catch(function(){ unlocked=false; a.muted=false; }); else back();
}
['pointerdown','touchstart','keydown'].forEach(function(ev){ document.addEventListener(ev,unlock,{capture:true,passive:true}); });
function strobe(on){
  var ov=document.getElementById('sirenOv'); clearInterval(strobeT);
  if(!ov) return;
  if(on){ var k=0; strobeT=setInterval(function(){ k++; ov.style.background = k%2 ? '#ffffff' : ''; ov.style.color = k%2 ? '#B71C1C' : ''; },140); }
  else { ov.style.background=''; ov.style.color=''; }
}

/* ---------- sağlık kartı ---------- */
function card(){
  var D=data(), p=D.profile||{}, c=D.contacts||[];
  var e=function(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(ch){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch];}); };
  var row=function(k,v){ return '<div class="wc-r"><span>'+k+'</span><b>'+(v?e(v):'—')+'</b></div>'; };
  var el=document.getElementById('webCard');
  if(!el){ el=document.createElement('div'); el.id='webCard'; document.body.appendChild(el); }
  var empty=!(p.name||p.blood||p.allergies||p.address);
  el.innerHTML='<div class="wc-in"><div class="wc-h">✚ SAĞLIK KARTI<small>Medical ID</small></div>'+
    (empty?'<p class="wc-e">Sağlık kartı henüz doldurulmamış. SOSYA ayarlarından doldurabilirsin.</p>':
    row('Ad Soyad / Name',p.name)+row('Kan grubu / Blood type',p.blood)+row('Alerjiler / Allergies',p.allergies)+row('Adres / Address',p.address)+
    '<div class="wc-r"><span>Acil durum kişileri / Emergency contacts</span>'+(c.length?c.map(function(x){ return '<a href="tel:'+e(x.phone)+'">'+e(x.name)+(x.rel?' ('+e(x.rel)+')':'')+' · '+e(x.phone)+'</a>'; }).join(''):'<b>—</b>')+'</div>')+
    '<button class="btn full" id="wcClose" style="margin-top:16px;height:52px">Kapat</button></div>';
  el.classList.add('on');
  el.querySelector('#wcClose').onclick=function(){ el.classList.remove('on'); };
}
var css=document.createElement('style');
css.textContent='#webCard{position:fixed;inset:0;z-index:80;background:#B71C1C;color:#fff;display:none;overflow:auto;padding:calc(20px + env(safe-area-inset-top)) 18px calc(20px + env(safe-area-inset-bottom))}#webCard.on{display:block}'+
'.wc-in{max-width:520px;margin:0 auto}.wc-h{font-size:28px;font-weight:900;letter-spacing:.5px;margin:10px 0 18px}.wc-h small{display:block;font-size:14px;font-weight:600;opacity:.8;letter-spacing:0}'+
'.wc-r{background:rgba(255,255,255,.13);border-radius:16px;padding:12px 14px;margin-bottom:10px}.wc-r span{display:block;font-size:12.5px;opacity:.8;margin-bottom:4px}.wc-r b{font-size:18px;white-space:pre-wrap}'+
'.wc-r a{display:block;color:#fff;font-weight:700;font-size:17px;padding:4px 0;text-decoration:none}.wc-e{font-size:16px;line-height:1.5}#webCard .btn{background:#fff;color:#B71C1C}'+
'@supports(padding:env(safe-area-inset-top)){header{padding-top:calc(14px + env(safe-area-inset-top))}#settings .top{padding-top:calc(12px + env(safe-area-inset-top))}}';
document.head.appendChild(css);

/* ---------- köprü ---------- */
var N={
  isWeb:true,
  version:function(){ return '2.4 Web'; },
  getData:function(){ return ls(KEY)||'{}'; },
  setData:function(s){ ls(KEY,s); },
  perms:function(){ return JSON.stringify({sms:true,loc:locOk,gps:true,call:true,notif:true}); },
  askPerms:function(list){
    if(String(list).indexOf('loc')>=0) getLoc(function(){ fire('onPerms'); }, true);
    else fire('onPerms');
  },
  vibrate:function(ms){ try{ if(navigator.vibrate) navigator.vibrate(ms); }catch(e){} },
  sendAlert:function(){
    getLoc(function(l){
      lastMsg=buildMsg(l);
      var n=numbers().length;
      addHist('sos', n+' kişiye acil mesaj hazırlandı'+(l?'':' (konumsuz)'));
      go(smsUrl(numbers(), lastMsg));
      fire('onSend', l ? 'Mesaj hazır · konum ±'+l.acc+' m' : 'Mesaj hazır · konum bulunamadı', 1);
    }, true);
  },
  lastMsg:function(){ return lastMsg; },
  lastCount:function(){ return numbers().length; },
  smsAgain:function(){ go(smsUrl(numbers(), lastMsg||buildMsg(loc))); },
  smsCompose:function(m){ go(smsUrl(numbers(), m||lastMsg)); },
  whatsapp:function(m){ var ns=numbers(); go('https://wa.me/'+(ns.length===1?intl(ns[0]):'')+'?text='+encodeURIComponent(m||lastMsg)); },
  hasWa:function(){ return true; },
  waReady:function(){ return false; },
  locInfo:function(){ if(loc) fire('onLoc',loc); getLoc(function(l){ if(l) fire('onLoc',l); }); },
  dial:function(num){ go('tel:'+num); },
  share:function(t){
    if(navigator.share) navigator.share({text:t}).catch(function(){});
    else go('https://wa.me/?text='+encodeURIComponent(t));
  },
  siren:function(on){
    var a=ensureSiren(); sirenState=!!on;
    var st=data().settings||{};
    if(on){ a.muted=false; a.volume=1; a.currentTime=0; var p=a.play(); if(p&&p.catch) p.catch(function(){}); if(st.strobe!==false) strobe(true); if(navigator.vibrate) navigator.vibrate([400,200,400,200,400]); }
    else { a.pause(); a.currentTime=0; strobe(false); }
  },
  sirenOn:function(){ return sirenState; },
  card:card,
  history:function(){ return JSON.stringify(hist()); },
  clearHistory:function(){ ls(HKEY,'[]'); },
  test:function(){
    var ns=numbers(); if(!ns.length) return -2;
    var p=(data().profile||{}).name||'Bir yakının';
    go(smsUrl(ns, p+" SOSYA'da seni acil durum kişisi olarak ekledi. Acil bir durumda konumu bu numaraya SMS ile gelecek. Bu bir test mesajıdır."));
    addHist('test','Deneme SMS\'i hazırlandı'); return ns.length;
  },
  lastError:function(){ return ''; },
  openUrl:function(u){ window.open(u,'_blank','noopener'); },
  appSettings:function(){ alert(IOS?'Konum izni için: Ayarlar › Gizlilik ve Güvenlik › Konum Servisleri › Safari Web Siteleri › "Uygulamayı Kullanırken". Sonra SOSYA\'yı yeniden aç.':'Konum izni için: adres çubuğundaki kilit/ayar simgesine dokun › İzinler › Konum › İzin ver.'); },
  gpsSettings:function(){ N.appSettings(); },
  accessSettings:function(){},
  addTile:function(){ return false; },
  addWidget:function(){ return false; }
};
if('contacts' in navigator && 'select' in navigator.contacts){
  N.pickContact=function(){
    navigator.contacts.select(['name','tel'],{multiple:false}).then(function(r){
      if(r&&r[0]) fire('onContact',{name:(r[0].name||[])[0]||'',phone:(r[0].tel||[])[0]||''});
    }).catch(function(){});
  };
}
document.addEventListener('visibilitychange',function(){ if(!document.hidden) fire('onAppResume'); });
window.Native=N;
if('serviceWorker' in navigator) window.addEventListener('load',function(){ navigator.serviceWorker.register('sw.js').catch(function(){}); });
})();
