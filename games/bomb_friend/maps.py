"""Authoritative arena layouts: all rectangles are solid, reflecting walls."""
SIZE=14.0
MIN,MAX=-6.55,6.55
STARTS=((-6.,4.3),(6.,-4.3),(6.,4.3),(-6.,-4.3))
CLASSIC='기본 경기장'
RICOCHET='반사 놀이터'
# Centers move with the reduced arena; wall thickness is kept, not rescaled.
MAPS={
    CLASSIC:((-3.675,-2.625,1.8,1.15),(3.675,2.625,1.8,1.15),(3.5,-4.375,1.1,1.1),(-3.5,4.375,1.1,1.1),(0,-4.9,2.1,.65),(0,4.9,2.1,.65),(-4.944,.35,1.2,1.1),(4.944,-.35,1.2,1.1)),
    RICOCHET:((-2.363,-1.575,.55,3),(2.363,1.575,.55,3),(0,-4.2,3,.55),(0,4.2,3,.55),(-4.375,0,.6,2.8),(4.375,0,.6,2.8)),
}
def previews(_count=4):
    # Small test-lobby cards use the same rectangles as the authoritative server.
    return [{'name':name,'rows':[''.join('#' if any(abs((x-6.5)-ox)<w/2 and abs((z-6.5)-oz)<d/2 for ox,oz,w,d in obs) else '.' for x in range(14)) for z in range(14)]} for name,obs in MAPS.items()]
