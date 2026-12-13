// Visual palette only; original obstacle colors remain family identifiers.
const palettes={
  '#a1dbc3':{body:'#42977b',top:'#77c5a6',edge:'#28664f'},
  '#efaaa1':{body:'#cf665b',top:'#ef9384',edge:'#943e38'},
  '#f3c576':{body:'#f3c576',top:'#f5d797',edge:'#986b32'},
  '#b2d7ee':{body:'#b2d7ee',top:'#c5e3f4',edge:'#527e99'},
};
export function wallPalette(o){return palettes[o.color]||{body:o.color,top:o.top,edge:'#45685a'}}
