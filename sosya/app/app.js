(function(){
'use strict';
var N = window.Native || {};
function call(fn){ try{ if(N[fn]) return N[fn].apply(N, [].slice.call(arguments,1)); }catch(e){} return null; }
var $ = function(s){ return document.querySelector(s); };
var $$ = function(s){ return [].slice.call(document.querySelectorAll(s)); };
function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
var HOLD = 1500;
var LITE = /Lite/.test(String((window.Native&&Native.version&&Native.version())||''));

var D;
function load(){
  try{ D = JSON.parse(call('getData') || '{}'); }catch(e){ D = {}; }
  D.profile = D.profile || {}; D.contacts = D.contacts || [];
  D.settings = Object.assign({countdown:5, callMode:'none', siren:false, notif:true, wa:true, strobe:true, num:'112'}, D.settings || {});
}
function save(){ call('setData', JSON.stringify(D)); }
var P = {};
function perms(){ try{ P = JSON.parse(call('perms') || '{}'); }catch(e){ P = {}; } }

var toastT;
function toast(m, ms){ var t=$('#toast'); t.textContent=m; t.classList.add('on'); clearTimeout(toastT); toastT=setTimeout(function(){t.classList.remove('on');},ms||2800); }
function vib(ms){ call('vibrate', ms); }

/* ---------- sheet ---------- */
var sheetOpen=false;
function sheet(html, bind){
  $('#sheetBody').innerHTML = html;
  $('#scrim').classList.add('on'); $('#sheet').classList.add('on'); sheetOpen=true;
  if(bind) bind($('#sheetBody'));
}
function closeSheet(){ $('#scrim').classList.remove('on'); $('#sheet').classList.remove('on'); sheetOpen=false; }
$('#scrim').onclick = closeSheet;

/* ---------- hold-to-trigger ---------- */
function holdable(el, onDone){
  var raf=0, start=0, fired=false, lastSec=0, fill=el.querySelector('.fill'), cnt=el.querySelector('.cnt');
  function frame(t){
    var e=t-start, p=Math.min(1,e/HOLD);
    fill.style.height=(p*100)+'%';
    var q=Math.floor(e/500);
    if(q!==lastSec){ lastSec=q; vib(40); }
    cnt.textContent='';
    if(p>=1){ fired=true; stop(); vib(400); onDone(); return; }
    raf=requestAnimationFrame(frame);
  }
  function begin(e){ if(e.target.closest('.reset')) return; e.preventDefault(); fired=false; lastSec=0; el.classList.add('hold'); start=performance.now(); raf=requestAnimationFrame(frame); }
  function stop(){ cancelAnimationFrame(raf); el.classList.remove('hold'); fill.style.height='0'; }
  function cancel(){ if(!el.classList.contains('hold')) return; stop(); if(!fired) toast('1,5 saniye basılı tutmalısın'); }
  el.addEventListener('pointerdown',begin);
  el.addEventListener('pointerup',cancel);
  el.addEventListener('pointerleave',cancel);
  el.addEventListener('pointercancel',cancel);
  el.addEventListener('contextmenu',function(e){e.preventDefault();});
}

/* ---------- top: messages, then call ---------- */
var stage = 0; // 0 ready, 1 sending, 2 sent (next hold calls)
var IC_MSG='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M12 7v4"/><path d="M12 14h.01"/></svg>';
var IC_CALL='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/></svg>';
function renderTop(){
  var b=$('#topBtn'), n=D.contacts.length, num=D.settings.num;
  b.classList.toggle('call', stage===2);
  $('#resetBtn').classList.toggle('on', stage===2);
  if(stage===2){
    $('#topIc').innerHTML=IC_CALL; $('#topTitle').textContent=num+"'Yİ ARA";
    $('#topSub').textContent=(N.isWeb?'Mesaj hazırlandı. ':'Mesajlar gitti. ')+'Basılı tut, '+num+' arama ekranı açılsın';
  } else {
    $('#topIc').innerHTML=IC_MSG; $('#topTitle').textContent= stage===1 ? 'GÖNDERİLİYOR' : 'ACİL MESAJ';
    $('#topSub').textContent = n ? (N.isWeb?'1,5 saniye basılı tut · konumunla mesaj hazırlansın, '+(n===1?esc(D.contacts[0].name):n+' kişiye')+' gönder':'1,5 saniye basılı tut · '+(n===1?esc(D.contacts[0].name):n+' kişiye')+' konumunu gönder (SMS'+(D.settings.wa?' + WhatsApp':'')+')') : 'Önce ayarlardan acil kişilerini ekle';
  }
}
var waOpened=false;
holdable($('#topBtn'), function(){
  if(stage===2){ showCall(); return; }
  if(stage===1) return;
  if(!D.contacts.length){ sheet('<h3>Acil kişi yok</h3><p>Mesaj gidebilmesi için en az bir kişi eklemelisin.</p><button class="btn red full" id="goC">Kişi ekle</button>', function(r){ r.querySelector('#goC').onclick=function(){ closeSheet(); openSettings(); }; }); return; }
  if(!P.sms){ if(D.settings.smsAsked){ smsGuide(); } else { D.settings.smsAsked=true; save(); askedOnce=true; call('askPerms','sms,loc'); } return; }
  stage=1; waOpened=false; renderTop(); setStat('Konum alınıyor…');
  call('sendAlert');
  if(!N.sendAlert){ setTimeout(function(){ window.onSend('2 kişiye konumlu SMS gönderildi.',1); },800); }
});
function setStat(t){ var s=$('#topStat'); s.textContent=t||''; s.classList.toggle('on',!!t); }
window.onSend=function(msg, st){
  setStat(msg.split('\n')[0]);
  if(st>=1 && stage===1){
    stage=2; renderTop();
    if(!waOpened && N.isWeb){
      waOpened=true;
      setTimeout(function(){ sheet('<h3>Mesajın hazır</h3><p>SMS uygulamasında kişilerin ve mesajın hazır, <b>Gönder</b>\'e bas. Açılmadıysa aşağıdan aç.'+(D.settings.wa?' Sonra WhatsApp\'tan da yolla.':'')+'</p><div class="btns"><button class="btn red full" id="smsGo" style="height:54px">SMS\'i aç</button>'+(D.settings.wa?'<button class="btn full" id="waGo" style="height:54px;background:#25D366;color:#fff">WhatsApp\'tan gönder</button>':'')+'</div>',
        function(r){ r.querySelector('#smsGo').onclick=function(){ call('smsAgain'); if(!D.settings.wa) closeSheet(); };
          var w=r.querySelector('#waGo'); if(w) w.onclick=function(){ closeSheet(); call('whatsapp', call('lastMsg')||''); }; }); },900);
    } else if(!waOpened){
      waOpened=true;
      var m=call('lastMsg')||'';
      smsRes=call('lastCount'); smsOk=0; smsFail=0; smsErr=''; composed=false;
      if(D.settings.wa && call('hasWa')){
        if(call('waReady')){ setStat('WhatsApp\'tan gönderiliyor…'); waRes='…'; call('waAuto', m); return; }
        waRes='manual'; setTimeout(function(){ call('whatsapp', m); },300);
      } else waRes=null;
      showCall();
    }
  }
};
$('#resetBtn').onclick=function(e){ e.stopPropagation(); stage=0; setStat(''); renderTop(); };

/* call screen */
var lastLoc=null, smsRes=null, waRes=null;
function showCall(){
  renderSay(); $('#callOv').classList.add('on');
  call('locInfo');
}
var smsOk=0, smsFail=0, smsErr='', composed=false, testing=false;
window.onSmsResult=function(ok,fail,err){ smsOk=ok; smsFail=fail; smsErr=err; if($('#callOv').classList.contains('on')) renderStatus(); };
function renderStatus(){
  var h='';
  if(!N.isWeb && smsRes!=null){
    var failed = smsRes<=0 || smsFail>0;
    if(!failed && smsOk>0) h+='<div class="okline">✓ SMS '+smsRes+' kişiye iletildi</div>';
    else if(!failed) h+='<div class="okline">… SMS '+smsRes+' kişiye gönderiliyor</div>';
    else {
      var why = smsRes===-1?'SMS izni kapalı':smsRes===-2?'kayıtlı kişi yok':(smsErr||call('lastError')||'hat hatası');
      h+='<div class="badline">✕ SMS gitmedi: '+esc(why)+' <button class="btn sm" id="smsFix">SMS\'i elle gönder</button></div>';
      if(!composed && smsRes!==-2 && !(waRes==='…')){ composed=true; setTimeout(function(){ call('smsCompose', call('lastMsg')||''); },500); }
    }
  }
  if(waRes){
    if(waRes==='…') h+='<div class="okline">… WhatsApp gönderiliyor</div>';
    else if(waRes==='manual') h+='<div class="badline">WhatsApp açıldı, kişileri seçip Gönder\'e bas.'+(LITE?'':' <button class="btn sm" id="waFix">Otomatiği aç</button>')+'</div>';
    else h+='<div class="okline">✓ WhatsApp '+waRes+' kişiye gönderildi</div>';
  }
  $('#callStatus').innerHTML=h;
  var f=$('#smsFix'); if(f) f.onclick=function(){ if(smsRes===-1) smsGuide(); call('smsCompose', call('lastMsg')||''); };
  var w=$('#waFix'); if(w) w.onclick=waGuide;
}
window.nativeAction=function(a){
  if(a==='siren'){ sirenOn(); return; }
  if(a.indexOf('sent:')===0){ waRes=a.slice(5); setStat('Mesajlar gönderildi'); showCall(); }
};
window.onLoc=function(l){ lastLoc=l; renderSay(); };
function renderSay(){
  var p=D.profile, rows=[];
  rows.push(['Durum','Acil yardım istiyorum']);
  if(p.name) rows.push(['Adım',p.name]);
  if(lastLoc){
    if(lastLoc.addr) rows.push(['Bulunduğum yer',lastLoc.addr]);
    rows.push(['Koordinat',lastLoc.lat.toFixed(5)+', '+lastLoc.lng.toFixed(5)+'  (±'+lastLoc.acc+' m)']);
  } else rows.push(['Bulunduğum yer','Konum bulunuyor…']);
  if(p.address) rows.push(['Ev adresim',p.address]);
  if(p.blood) rows.push(['Kan grubum',p.blood]);
  if(p.allergies) rows.push(['Sağlık',p.allergies]);
  renderStatus();
  $('#callBig').textContent='📞  '+D.settings.num+"'Yİ ARA";
  $('#sayBox').innerHTML=rows.map(function(r){ return '<div class="say"><span>'+esc(r[0])+'</span><b>'+esc(r[1])+'</b></div>'; }).join('');
}
$('#callBig').onclick=function(){ if(N.callNow) call('callNow', D.settings.num); else call('dial', D.settings.num); };
$('#callClose').onclick=function(){ $('#callOv').classList.remove('on'); };
$('#callShare').onclick=function(){ var t='Acil durum! Konumum: '+(lastLoc?lastLoc.link:'bulunamadı')+(lastLoc&&lastLoc.addr?' ('+lastLoc.addr+')':''); call('share',t); };

/* ---------- bottom: siren ---------- */
function sirenOn(){ $('#sirenOv').classList.add('on'); call('siren', true); }
function sirenOff(){ $('#sirenOv').classList.remove('on'); call('siren', false); }
holdable($('#botBtn'), sirenOn);
$('#sirenStop').onclick=sirenOff;


/* ---------- settings panel ---------- */
var setOpen=false;
function openSettings(){ setOpen=true; $('#settings').classList.add('on'); $('#settings .body').scrollTop=0; renderSettings(); }
function closeSettings(){ setOpen=false; $('#settings').classList.remove('on'); render(); }
$('#gearBtn').onclick=openSettings; $('#setBack').onclick=closeSettings;
$('#statusPill').onclick=function(){
  if(!(P.sms&&P.loc)) call('askPerms','sms,loc,call,notif'); else openSettings();
};
window.handleBack=function(){
  if(sheetOpen){ closeSheet(); return true; }
  if($('#sirenOv').classList.contains('on')){ sirenOff(); return true; }
  if($('#callOv').classList.contains('on')){ $('#callOv').classList.remove('on'); return true; }
  if(setOpen){ closeSettings(); return true; }
  return false;
};

/* contacts */
function renderContacts(){
  var L=$('#contactList');
  if(!D.contacts.length){ L.innerHTML='<div class="empty">Henüz kimse yok.<br>Annen, baban, kardeşin ya da yakın bir arkadaşını ekle.</div>'; return; }
  L.innerHTML = D.contacts.map(function(c,i){
    return '<div class="li"><div class="av">'+esc((c.name||'?').trim().charAt(0).toUpperCase())+'</div><div class="grow"><div class="n">'+esc(c.name)+'</div><div class="m">'+esc(c.phone)+(c.rel?' · '+esc(c.rel):'')+'</div></div>'+
      '<button class="icon-btn" data-del="'+i+'" aria-label="Sil"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button></div>';
  }).join('');
  L.querySelectorAll('[data-del]').forEach(function(b){ b.onclick=function(){ var i=+b.dataset.del, c=D.contacts[i];
    sheet('<h3>'+esc(c.name)+' silinsin mi?</h3><p>Acil durumda bu kişiye artık mesaj gitmeyecek.</p><div class="btns"><button class="btn red full" id="dY">Sil</button><button class="btn full" id="dN">Vazgeç</button></div>',
      function(r){ r.querySelector('#dY').onclick=function(){ D.contacts.splice(i,1); save(); closeSheet(); renderSettings(); }; r.querySelector('#dN').onclick=closeSheet; }); }; });
}
function normPhone(p){
  p=String(p||'').replace(/[^\d+]/g,'');
  if(/^5\d{9}$/.test(p)) return '0'+p;
  return p;
}
var RELS=['Anne','Baba','Kardeş','Eş','Arkadaş','Akraba'];
function contactSheet(c){
  c=c||{name:'',phone:'',rel:''};
  sheet('<h3>Acil kişi</h3><label class="f"><span>İsim</span><input class="in" id="cN" value="'+esc(c.name)+'" placeholder="Örn. Annem"></label><label class="f"><span>Telefon</span><input class="in" id="cP" type="tel" value="'+esc(c.phone)+'" placeholder="05xx xxx xx xx"></label>'+
    '<div class="f" style="margin-bottom:14px"><span style="display:block;font-size:12.5px;font-weight:700;color:var(--mut);margin:0 2px 8px">Yakınlık (isteğe bağlı)</span><div class="chips">'+RELS.map(function(r){return '<button class="chip'+(c.rel===r?' on':'')+'" data-r="'+r+'">'+r+'</button>';}).join('')+'</div></div>'+
    '<button class="btn red full" id="cSave">Kaydet</button>',
    function(r){
      var rel=c.rel||'';
      r.querySelectorAll('[data-r]').forEach(function(b){ b.onclick=function(){ rel = rel===b.dataset.r?'':b.dataset.r; r.querySelectorAll('[data-r]').forEach(function(x){x.classList.toggle('on',x.dataset.r===rel);}); }; });
      r.querySelector('#cSave').onclick=function(){
        var n=r.querySelector('#cN').value.trim(), p=normPhone(r.querySelector('#cP').value);
        if(!n){ toast('İsim gir'); return; }
        if(p.replace(/\D/g,'').length<7){ toast('Geçerli bir numara gir'); return; }
        if(D.contacts.some(function(x){return normPhone(x.phone)===p;})){ toast('Bu numara zaten ekli'); return; }
        if(D.contacts.length>=5){ toast('En fazla 5 kişi'); return; }
        D.contacts.push({name:n,phone:p,rel:rel}); save(); closeSheet(); renderSettings(); toast(n+' eklendi');
      };
    });
}
$('#manualC').onclick=function(){ if(D.contacts.length>=5){ toast('En fazla 5 kişi ekleyebilirsin'); return; } contactSheet(); };
$('#pickC').onclick=function(){ if(D.contacts.length>=5){ toast('En fazla 5 kişi ekleyebilirsin'); return; } call('pickContact'); };
window.onContact=function(c){ if(c&&c.phone) contactSheet({name:c.name||'',phone:normPhone(c.phone),rel:''}); };
$('#testBtn').onclick=function(){
  if(!D.contacts.length){ toast('Önce kişi ekle'); return; }
  if(!P.sms){ call('askPerms','sms'); return; }
  sheet('<h3>Deneme SMS\'i</h3><p>'+D.contacts.length+' kişiye "seni acil durum kişisi olarak ekledim" diye bir test mesajı gidecek. Normal SMS ücreti uygulanabilir.</p><button class="btn red full" id="tY">Gönder</button>',
    function(r){ r.querySelector('#tY').onclick=function(){ save(); testing=true; smsOk=0; smsFail=0; var n=call('test'); closeSheet(); if(N.isWeb){ testing=false; if(n>0) toast('Mesajlar açıldı, Gönder\'e bas',4000); renderHist(); return; }
      if(n>0){ toast('Gönderiliyor…'); setTimeout(function(){ if(testing){ testing=false; toast(smsFail? 'SMS gitmedi: '+(smsErr||'hat hatası') : smsOk? 'Deneme SMS\'i iletildi ✓' : 'Operatörden yanıt gelmedi, Mesajlar\'dan kontrol et',5000); renderHist(); } },6000); }
      else { toast(n===-1?'SMS izni kapalı':'Gönderilemedi: '+(call('lastError')||'')); } }; });
};

/* profile */
var BLOODS=['A Rh+','A Rh−','B Rh+','B Rh−','AB Rh+','AB Rh−','0 Rh+','0 Rh−'];
function renderProfile(){
  $$('[data-p]').forEach(function(i){ if(document.activeElement!==i) i.value=D.profile[i.dataset.p]||''; });
  $('#bloodChips').innerHTML = BLOODS.map(function(b){ return '<button class="chip'+(D.profile.blood===b?' on':'')+'" data-b="'+b+'">'+b+'</button>'; }).join('');
  $$('#bloodChips .chip').forEach(function(c){ c.onclick=function(){ D.profile.blood = D.profile.blood===c.dataset.b?'':c.dataset.b; save(); renderProfile(); }; });
}
var saveT;
$$('[data-p]').forEach(function(i){ i.addEventListener('input',function(){ D.profile[i.dataset.p]=i.value; clearTimeout(saveT); saveT=setTimeout(save,400); }); });
$('#previewCard').onclick=function(){ save(); call('card'); };

/* options */
$$('#segNum button').forEach(function(b){ b.onclick=function(){ D.settings.num=b.dataset.v; save(); renderSettings(); }; });
$('#swWa').onclick=function(){ D.settings.wa=!D.settings.wa; save(); renderSettings(); };
$('#waAutoBtn').onclick=function(){ if(call('waReady')) call('accessSettings'); else waGuide(); };
$('#swStrobe').onclick=function(){ D.settings.strobe=!D.settings.strobe; save(); renderSettings(); };
$('#swNotif').onclick=function(){ D.settings.notif=!D.settings.notif; if(D.settings.notif&&!P.notif) call('askPerms','notif'); save(); renderSettings(); };
function addTile(){
  if(P.tileApi && call('addTile')) return;
  sheet('<h3>Hızlı ayarlara SOS ekle</h3><p>1. Ekranın üstünden iki kez aşağı kaydır.<br>2. Kalem / düzenle simgesine dokun.<br>3. "SOS" kutucuğunu üst sıraya sürükle.</p><button class="btn red full" id="tDone">Tamam</button>',
    function(r){ r.querySelector('#tDone').onclick=function(){ D.settings.tileAdded=true; save(); closeSheet(); renderSettings(); }; });
}
window.onTile=function(code){ if(code===1||code===2){ D.settings.tileAdded=true; save(); toast('SOS kutucuğu eklendi'); renderSettings(); } else if(code===-1){ P.tileApi=false; addTile(); } };
$('#addTile').onclick=addTile;
$('#addWidget').onclick=function(){
  if(call('addWidget')){ D.settings.widgetAdded=true; save(); renderSettings(); }
  else sheet('<h3>Widget ekle</h3><p>Ana ekranda boş bir yere basılı tut, "Widget\'lar"a dokun, SOSYA\'yı bul ve ekrana sürükle.</p><button class="btn red full" id="wDone">Tamam</button>',
    function(r){ r.querySelector('#wDone').onclick=function(){ D.settings.widgetAdded=true; save(); closeSheet(); renderSettings(); }; });
};
$('#siteLink').onclick=function(){ call('openUrl','https://www.yusufalper.com.tr'); };

function renderPerms(){
  var rows=[
    ['SMS gönderme',P.sms,function(){ askedOnce=true; call('askPerms','sms'); }],
    ['Konum',P.loc,function(){ call('askPerms','loc'); }],
    ['GPS açık',P.gps,function(){ call('gpsSettings'); }],
    ['Telefon araması',P.call,function(){ call('askPerms','call'); }],
    ['Bildirimler',P.notif,function(){ call('askPerms','notif'); }]
  ];
  if(N.isWeb) rows=[rows[1]];
  var L=$('#permList'); L.innerHTML=rows.map(function(r,i){
    return '<div class="set"><i class="dot '+(r[1]?'y':'n')+'"></i><div class="grow"><b>'+r[0]+'</b></div>'+(r[1]?'<small style="color:var(--green);font-weight:700">Açık</small>':'<button class="btn sm" data-i="'+i+'">Aç</button>')+'</div>';
  }).join('')+'<div class="btns">'+(N.isWeb?'':'<button class="btn sm" id="smsHelp">SMS izni gri görünüyor</button>')+'<button class="btn sm ghost" id="appSet">Uygulama ayarlarını aç</button></div>';
  var sh=$('#smsHelp'); if(sh) sh.onclick=smsGuide;
  L.querySelectorAll('[data-i]').forEach(function(b){ b.onclick=rows[+b.dataset.i][2]; });
  $('#appSet').onclick=function(){ call('appSettings'); };
}
var HT={sos:'🆘',ok:'✅',timer:'🏠',timer_on:'⏱',cancel:'↩',test:'✉'};
function fmtHM(t){ var d=new Date(t); return ('0'+d.getHours()).slice(-2)+':'+('0'+d.getMinutes()).slice(-2); }
function renderHist(){
  var h=[]; try{ h=JSON.parse(call('history')||'[]'); }catch(e){}
  $('#histList').innerHTML = h.length ? h.slice(0,15).map(function(x){
    return '<div class="li"><div style="font-size:18px;width:26px;text-align:center">'+(HT[x.type]||'•')+'</div><div class="grow"><div>'+esc(x.d)+'</div><time>'+new Date(x.t).toLocaleDateString('tr-TR')+' '+fmtHM(x.t)+'</time></div></div>'; }).join('')
    : '<div class="empty" style="padding:10px">Henüz kayıt yok.</div>';
}
$('#clearHist').onclick=function(){ call('clearHistory'); renderHist(); };

function renderSettings(){
  renderContacts(); renderProfile(); renderPerms(); renderHist();
  $$('#segNum button').forEach(function(b){ b.classList.toggle('on',b.dataset.v===D.settings.num); });
  $('#swWa').classList.toggle('on',!!D.settings.wa);
  var wr=!!call('waReady'); var ab=$('#waAutoBtn'); if(ab){ ab.textContent=wr?'Açık':'Aç'; ab.className='btn sm'+(wr?'':' red'); $('#waAutoSub').textContent= wr?'Gönder\'e SOSYA basıyor':'Kapalı: WhatsApp açılır, Gönder\'e sen basarsın'; }
  $('#swStrobe').classList.toggle('on',!!D.settings.strobe);
  $('#swNotif').classList.toggle('on',!!D.settings.notif);
  $('#addTile').textContent=D.settings.tileAdded?'Eklendi':'Ekle';
  $('#addWidget').textContent=D.settings.widgetAdded?'Eklendi':'Ekle';
}
function render(){
  renderTop();
  var ready = P.sms && P.loc && D.contacts.length>0;
  var pill=$('#statusPill'); pill.className='pill '+(ready?'ok':'warn');
  pill.querySelector('span').textContent = ready ? 'Hazır' : (!(P.sms&&P.loc) ? 'İzin ver' : 'Kişi ekle');
  if(setOpen) renderSettings();
}

/* ---------- restricted SMS guide (Android 13+ sideload) ---------- */
function smsGuide(){
  sheet('<h3>SMS izni gri mi görünüyor?</h3><p>Android, Play Store dışından kurulan uygulamalarda SMS iznini kilitler. 1 dakikada açılır:</p>'+
    '<div style="background:#F3F6FF;border-radius:16px;padding:12px 14px;font-size:15px;line-height:1.75;font-weight:500">1. Aşağıdaki düğmeyle uygulama bilgisini aç<br>2. Sağ üstteki <b>⋮</b> (üç nokta) simgesine dokun<br>3. <b>Kısıtlanmış ayarlara izin ver</b>\'i seç, şifrenle onayla<br>4. İzinler › SMS › <b>İzin ver</b><br>5. SOSYA\'ya geri dön</div>'+
    '<p style="margin-top:10px">Üç nokta görünmüyorsa önce SMS iznini bir kez açmayı dene, sonra tekrar bak.</p>'+
    '<button class="btn red full" id="gOpen" style="height:52px">Uygulama bilgisini aç</button>',
    function(r){ r.querySelector('#gOpen').onclick=function(){ closeSheet(); call('appSettings'); }; });
}

function waGuide(){
  D.settings.waAsked=true; save();
  sheet('<h3>WhatsApp otomatik gönderim</h3><p>Acil anda WhatsApp\'ta Gönder\'e senin yerine SOSYA basar. Bunun için bir kez Erişilebilirlik izni vermen gerekiyor:</p>'+
    '<div style="background:#F3F6FF;border-radius:16px;padding:12px 14px;font-size:15px;line-height:1.75">1. Aşağıdaki düğmeyle <b>Erişilebilirlik</b>\'i aç<br>2. <b>Yüklü uygulamalar</b> › <b>SOSYA otomatik WhatsApp gönderimi</b><br>3. Anahtarı aç, <b>İzin ver</b>\'e dokun<br>4. Gri görünüyorsa önce uygulama bilgisinden <b>⋮ › Kısıtlanmış ayarlara izin ver</b></div>'+
    '<p style="margin-top:10px">SOSYA bu izinle sadece acil mesaj giderken WhatsApp\'taki Gönder\'e basar, başka hiçbir şeyi okumaz.</p>'+
    '<div class="btns"><button class="btn red full" id="aOpen" style="height:52px">Erişilebilirlik ayarlarını aç</button><button class="btn full" id="aInfo">Gri görünüyor: uygulama bilgisi</button></div>',
    function(r){ r.querySelector('#aOpen').onclick=function(){ closeSheet(); call('accessSettings'); }; r.querySelector('#aInfo').onclick=function(){ closeSheet(); call('appSettings'); }; });
}

/* ---------- start ---------- */
var askedOnce=false;
window.onPerms=function(){
  perms(); render();
  if(askedOnce){ askedOnce=false;
    if(!N.isWeb && !P.sms){ smsGuide(); return; }
    if(!N.isWeb && !LITE && D.settings.wa && call('hasWa') && !call('waReady') && !D.settings.waAsked){ waGuide(); return; }
    if(!D.contacts.length){ openSettings(); toast('Şimdi acil kişilerini ekle (en fazla 5)',4000); } }
};
window.onAppResume=function(){ perms(); if(setOpen) renderSettings(); if(call('sirenOn')) $('#sirenOv').classList.add('on'); else $('#sirenOv').classList.remove('on'); render(); };
$('#ver').textContent = call('version')||'2.0';
if(LITE) $('#rowWaAuto').style.display='none';
if(N.isWeb){
  ['rowStrobe','rowNotif','rowTile','rowWidget','rowWaAuto'].forEach(function(id){ $('#'+id).style.display='none'; });
  if(!(navigator.standalone||matchMedia('(display-mode: standalone)').matches)) $('#rowHome').style.display=''; if(!N.pickContact) $('#pickC').style.display='none';
  $('#sirenNote').textContent='Telefonunun sesini sonuna kadar aç';
  $('#previewCard').textContent='Sağlık kartını göster';
  $('#addHome').onclick=function(){ sheet('<h3>Ana ekrana ekle</h3><p><b>iPhone (Safari):</b> alttaki Paylaş simgesine (kare ve ok) dokun, "Ana Ekrana Ekle"yi seç.<br><br><b>Android (Chrome):</b> sağ üstteki ⋮ menüsünden "Ana ekrana ekle"yi seç.</p><button class="btn red full" id="hOk">Tamam</button>', function(r){ r.querySelector('#hOk').onclick=closeSheet; }); };
}
load(); perms(); render();
if(call('sirenOn')) $('#sirenOv').classList.add('on');
if(!(P.sms && P.loc && P.call && P.notif)){
  askedOnce=true;
  setTimeout(function(){ call('askPerms','sms,loc,call,notif'); }, 400);
} else if(!D.contacts.length){ openSettings(); toast('Acil kişilerini ekle (en fazla 5)',4000); }
})();
