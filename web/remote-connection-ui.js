// Laptop-only connection feedback. It never changes the player or match session.
function createRemoteConnectionUi({doc, origin, requestCode}) {
  const style=doc.createElement('style');
  style.textContent=`
    .remote-connection[hidden],.remote-connection-details[hidden]{display:none!important}
    .remote-connection{position:fixed;z-index:120;top:12px;right:12px;width:min(330px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;box-sizing:border-box;padding:14px;border:1px solid #dce1e2;border-radius:14px;background:#fff;color:#292d2f;box-shadow:0 6px 20px #18242524;text-align:left;font:14px/1.5 system-ui,sans-serif}
    .remote-connection-compact{top:auto;bottom:12px;width:auto;padding:6px}.remote-connection-compact h2,.remote-connection-compact p{display:none}.remote-connection.remote-connection-compact button{margin:0}
    .remote-connection h2{margin:0 0 5px;font-size:16px}.remote-connection p{margin:5px 0;color:#555d60}.remote-connection button{min-height:40px;margin:8px 5px 0 0;padding:8px 12px;border:0;border-radius:10px;background:#c54733;color:#fff;font:700 13px system-ui;cursor:pointer}.remote-connection button:disabled{opacity:.55;cursor:wait}.remote-connection button:focus-visible{outline:3px solid #327b85;outline-offset:2px}
    .remote-connection-details{margin-top:10px;padding-top:10px;border-top:1px solid #e5e8e9}.remote-connection-details img{display:block;width:190px;height:190px;max-width:100%;background:white}.remote-connection-details code{display:block;overflow-wrap:anywhere;user-select:all;margin-top:6px;padding:5px;background:#f3f5f5;font:12px/1.4 monospace}.remote-connection-details small{display:block;overflow-wrap:anywhere;color:#5a6265}.remote-connection-note{font-size:12px}
  `;
  doc.head.append(style);
  const box=doc.createElement('section');box.className='remote-connection';box.hidden=true;box.setAttribute('role','status');box.setAttribute('aria-live','polite');
  const title=doc.createElement('h2'),description=doc.createElement('p'),button=doc.createElement('button'),details=doc.createElement('div');
  button.type='button';button.textContent='새 QR 코드 만들기';
  details.className='remote-connection-details';details.hidden=true;
  const image=doc.createElement('img');image.alt='휴대폰 재연결 QR 코드';image.hidden=true;
  const help=doc.createElement('p'),address=doc.createElement('small'),code=doc.createElement('code'),note=doc.createElement('p'),close=doc.createElement('button');
  help.textContent='휴대폰으로 QR을 스캔하거나 아래 주소와 코드를 입력하세요.';
  address.textContent=origin+'/remote-controller?ui=20261206';note.className='remote-connection-note';note.textContent='코드는 최대 2분 동안 한 번만 사용할 수 있어요.';
  close.type='button';close.textContent='QR 닫기';close.onclick=()=>{details.hidden=true;};
  details.append(image,help,address,code,note,close);box.append(title,description,button,details);doc.body.append(box);
  let mode='hidden',generation=0,pendingId=null,qrUrl=null,expiry=null,timeout=null,toast=null;
  function clear(){generation++;pendingId=null;clearTimeout(expiry);clearTimeout(timeout);clearTimeout(toast);expiry=timeout=toast=null;if(qrUrl)URL.revokeObjectURL(qrUrl);qrUrl=null;image.hidden=true;image.removeAttribute('src');code.textContent='';details.hidden=true;}
  function disconnected(){if(mode==='phone'&&pendingId!==null)return;clear();box.className='remote-connection';mode='phone';box.hidden=false;title.textContent='휴대폰 연결이 끊겼어요';description.textContent='노트북은 새로고침하지 마세요. 진행 중인 게임은 계속돼요.';button.hidden=false;button.disabled=false;button.textContent='새 QR 코드 만들기';}
  function notConnected(){if(mode==='phone')return;clear();box.className='remote-connection';mode='phone';box.hidden=false;title.textContent='휴대폰 연결이 필요해요';description.textContent='새 QR을 만들어 연결해 주세요. 준비 시간이 지나면 게임이 시작될 수 있어요.';button.hidden=false;button.disabled=false;button.textContent='새 QR 코드 만들기';}
  function terminal(message){clear();box.className='remote-connection';mode='terminal';box.hidden=false;title.textContent='노트북 연결을 확인해 주세요';description.textContent=message;button.hidden=true;}
  function showConnected(){clear();mode='connected';box.className='remote-connection remote-connection-compact';box.hidden=false;title.textContent='휴대폰 컨트롤러';description.textContent='다시 연결하면 기존 휴대폰 연결이 해제돼요.';button.hidden=false;button.disabled=false;button.textContent='휴대폰 다시 연결';}
  function connected(reconnected){
    const restore=mode==='phone';clear();box.className='remote-connection';
    if(restore){mode='restored';box.hidden=false;title.textContent=reconnected?'휴대폰이 다시 연결됐어요':'휴대폰이 연결됐어요';description.textContent='필요한 경우 휴대폰에서 기울기·흔들기 센서를 켜 주세요.';button.hidden=true;toast=setTimeout(()=>{if(mode==='restored')showConnected();},4500);}
    else showConnected();
  }
  function error(message,id){if(mode!=='phone'||(id!==undefined && id!==pendingId))return;clearTimeout(timeout);pendingId=null;button.disabled=false;description.textContent=message||'새 QR 코드를 만들지 못했어요. 다시 눌러 주세요.';}
  button.onclick=()=>{
    if(mode!=='phone'&&mode!=='connected')return;const force=mode==='connected';clear();mode='phone';box.className='remote-connection';title.textContent='휴대폰 다시 연결';button.textContent='새 QR 코드 만들기';const token=generation;pendingId=token;button.disabled=true;description.textContent='기존 연결을 해제하고 새 QR을 만들고 있어요...';
    timeout=setTimeout(()=>{if(mode==='phone'&&generation===token)error('응답을 받지 못했어요. 연결 상태를 확인하고 다시 눌러 주세요.',token);},10000);
    if(!requestCode(token,force))error('연결 창을 사용할 수 없어요. 호스트에게 알려 주세요.',token);
  };
  async function codeReceived(value,seconds,id){
    if(mode!=='phone'||!button.disabled||id!==pendingId||typeof value!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(value))return;
    clearTimeout(timeout);pendingId=null;const token=generation,ttl=Math.max(1,Math.min(120,Number(seconds)||120));
    code.textContent=value;details.hidden=false;description.textContent='새 QR 코드로 휴대폰을 연결해 주세요. 진행 중인 게임은 계속돼요.';
    button.disabled=false;button.textContent='새 QR 다시 만들기';
    expiry=setTimeout(()=>{if(mode==='phone'&&generation===token){clear();button.disabled=false;description.textContent='코드가 만료됐어요. 새 QR 코드를 만들어 주세요.';}},ttl*1000);
    try{
      const url=origin+'/remote-controller?ui=20261206#'+encodeURIComponent(value);
      const response=await fetch('/remote-pair-qr',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url})});
      if(!response.ok)throw new Error('QR request failed');const blob=await response.blob();
      if(mode==='phone'&&generation===token){qrUrl=URL.createObjectURL(blob);image.src=qrUrl;image.hidden=false;}
    }catch(_){if(mode==='phone'&&generation===token)description.textContent='QR을 만들지 못했어요. 아래 주소와 코드를 직접 입력하거나 다시 시도해 주세요.';}
  }
  return {disconnected,notConnected,connected,terminal,error,codeReceived};
}
