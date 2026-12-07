// 표시 전용: 서버의 보유 시간만 사용하고 실제 폭발을 예측하지 않는다.
export function holdGauge(bomb){
  const remaining=bomb?.hold_remaining;
  if(typeof remaining!=='number'||!Number.isFinite(remaining))return {ratio:1,color:'#f38255'};
  return {ratio:Math.max(0,Math.min(1,remaining/5)),color:remaining<=1?'#e75d4a':'#65bfa1'};
}
