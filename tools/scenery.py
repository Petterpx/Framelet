#!/usr/bin/env python3
"""山海来信 / Letters from mountain and sea.

Twenty-two original, deterministic travel illustrations.  No photographs,
downloaded resources, fonts, AI services, or other input images are used.
All shapes, light, paper texture, and small details originate in this file.

Usage: python tools/scenery.py [--output assets/demo] [--only 1 2 ...]
Requires numpy, Pillow, scipy, and skia-python.  WebP output is 1440 × 900.
The contact sheet is opt-in, so normal use writes only the twenty-two assets.
"""

from __future__ import annotations

import argparse
import math
from pathlib import Path
import random

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter
import skia


W, H = 1440, 900
TAU = math.tau
INK = "#203c4a"
DEEP = "#193643"
PAPER = "#ebe6d6"
CREAM = "#f1ddae"
ORANGE = "#ca7f4d"


def rgba(c, a=255):
    if isinstance(c, tuple):
        return skia.ColorSetARGB(a, *c[:3])
    c = c.lstrip("#")
    return skia.ColorSetARGB(a, *tuple(int(c[i:i+2], 16) for i in (0, 2, 4)))


def mix(a, b, t):
    aa = [int(a.lstrip("#")[i:i+2], 16) for i in (0, 2, 4)]
    bb = [int(b.lstrip("#")[i:i+2], 16) for i in (0, 2, 4)]
    return "#" + "".join(f"{round(x+(y-x)*t):02x}" for x, y in zip(aa, bb))


class Scene:
    def __init__(self, number):
        self.number = number
        self.r = random.Random(60491 + number * 1777)
        self.surf = skia.Surface(W, H)
        self.c = self.surf.getCanvas()

    def paint(self, color, alpha=255, stroke=0):
        p = skia.Paint(AntiAlias=True, Color=rgba(color, alpha))
        if stroke:
            p.setStyle(skia.Paint.kStroke_Style)
            p.setStrokeWidth(stroke)
            p.setStrokeCap(skia.Paint.kRound_Cap)
            p.setStrokeJoin(skia.Paint.kRound_Join)
        return p

    def rect(self, x, y, w, h, color, alpha=255, stroke=0):
        self.c.drawRect(skia.Rect.MakeXYWH(x, y, w, h), self.paint(color, alpha, stroke))

    def ellipse(self, x, y, rx, ry, color, alpha=255, stroke=0):
        self.c.drawOval(skia.Rect.MakeLTRB(x-rx, y-ry, x+rx, y+ry), self.paint(color, alpha, stroke))

    def poly(self, points, color, alpha=255, stroke=0, close=True):
        p = skia.Path()
        p.moveTo(*points[0])
        for v in points[1:]:
            p.lineTo(*v)
        if close:
            p.close()
        self.c.drawPath(p, self.paint(color, alpha, stroke))
        return p

    def path(self, commands, color, alpha=255, stroke=0):
        p = skia.Path()
        for item in commands:
            op, xy = item[0], item[1:]
            {"M": p.moveTo, "L": p.lineTo, "C": p.cubicTo,
             "Q": p.quadTo, "Z": p.close}[op](*xy)
        self.c.drawPath(p, self.paint(color, alpha, stroke))
        return p

    def line(self, points, color, width=1, alpha=255):
        return self.poly(points, color, alpha, width, False)

    def grad(self, colors, top=0, bottom=H, horizontal=False):
        p = skia.Paint()
        p.setShader(skia.GradientShader.MakeLinear(
            [(0, top), (W, top)] if horizontal else [(0, top), (0, bottom)],
            [rgba(c) for c in colors]))
        self.c.drawRect(skia.Rect.MakeLTRB(0, top, W, bottom), p)

    def glow(self, x, y, radius, color, alpha=100):
        p = skia.Paint(AntiAlias=True)
        p.setShader(skia.GradientShader.MakeRadial(
            (x, y), radius, [rgba(color, alpha), rgba(color, 0)]))
        self.c.drawCircle(x, y, radius, p)

    def sky(self, top="#6c929d", bottom="#e6c59b", sun=None):
        self.grad([top, bottom])
        if sun:
            x, y, radius = sun
            self.glow(x, y, radius*5, "#f8dfb3", 80)
            self.ellipse(x, y, radius, radius, "#f2dbaf", 245)

    def cloud(self, x, y, scale=1, color="#e9ded0", alpha=180):
        """Long drifting clouds, with overlapping washi-like wisps."""
        self.c.save(); self.c.translate(x,y); self.c.scale(scale,scale)
        self.path([("M",-245,13),("C",-214,5,-201,0,-178,3),
                   ("C",-161,-12,-137,-16,-111,-10),
                   ("C",-100,-24,-82,-22,-67,-23),
                   ("C",-50,-53,-6,-58,19,-39),
                   ("C",43,-42,53,-25,64,-17),
                   ("C",94,-26,123,-10,134,-7),
                   ("C",173,-14,201,10,244,11),
                   ("C",166,24,103,17,35,23),
                   ("C",-59,18,-110,31,-164,22),
                   ("Q",-212,22,-245,13),("Z",)],color,alpha)
        for j in range(5):
            yy=7+j*4
            x1=-194+j*18+self.r.uniform(-15,15)
            self.path([("M",x1,yy),("C",-80,yy-7,18,yy+8,151-j*19,yy+1)],
                      mix(color,"#b7c0b4",.24),max(12,alpha//6),.8)
        self.c.restore()

    def ridge(self, controls, color, bottom=H, facets=False, snow=False):
        """Faceted mountains with rough, engraved ridge edges."""
        pts = []
        for j in range(len(controls)-1):
            x1,y1=controls[j]; x2,y2=controls[j+1]
            n=max(2, int(abs(x2-x1)/7))
            relief=min(19,max(4,abs(y2-y1)*.095))
            # An uneven rhythm of broken shoulders avoids a row of triangles.
            phases=[self.r.uniform(0,TAU) for _ in range(3)]
            for k in range(n):
                t=k/n
                ripple=(math.sin(t*11+phases[0])*.54+math.sin(t*27+phases[1])*.25+
                        math.sin(t*51+phases[2])*.15)*relief*math.sin(math.pi*t)
                pts.append((x1+(x2-x1)*t,y1+(y2-y1)*t+ripple+self.r.uniform(-1.6,1.6)))
        pts.append(controls[-1])
        shape = self.poly(pts+[(controls[-1][0],bottom),(controls[0][0],bottom)],color)
        if facets:
            self.c.save(); self.c.clipPath(shape)
            paint=skia.Paint()
            paint.setShader(skia.GradientShader.MakeLinear([(0,min(y for _,y in controls)),(0,bottom)],
                [rgba(mix(color,PAPER,.11)),rgba(mix(color,INK,.07))]))
            self.c.drawRect(skia.Rect.MakeLTRB(-100,0,W+100,bottom),paint)
            for j,(x,y) in enumerate(controls[1:-1],1):
                if y < controls[j-1][1] and y < controls[j+1][1]:
                    nxt=controls[j+1]
                    shade=mix(color,"#e0ceaa",.15) if j%2 else mix(color,DEEP,.16)
                    dx=(nxt[0]-x)*.36
                    self.path([("M",x,y),("Q",x+14,y+71,x+dx*.6,y+127),
                               ("C",x+dx*.9,y+180,x+dx*.1,y+220,x+dx,y+285),
                               ("L",x+dx*2.2,bottom),("L",x+dx*.25,bottom),
                               ("Q",x-dx*.5,y+203,x+2,y+91),("Z",)],shade,220)
                    # Fine ravines branch downhill into the atmosphere.
                    for q in range(13):
                        t=(q+1)/16
                        xx=x+dx*t*self.r.uniform(.8,1.8)
                        yy=y+26+t*(bottom-y)*.78
                        leng=self.r.uniform(18,65)
                        self.path([("M",xx,yy),("Q",xx+14,yy+leng*.35,xx+11,yy+leng*.6),
                                   ("L",xx+27,yy+leng)],mix(color,INK,.3),self.r.randint(23,70),.8)
                        self.path([("M",xx+3,yy+2),("Q",xx+18,yy+leng*.4,xx+14,yy+leng*.6)],
                                  mix(color,PAPER,.35),self.r.randint(20,80),.7)
            # Topographic brushwork follows the terrain and thins with distance.
            for q in range(80):
                xx=self.r.uniform(controls[0][0],controls[-1][0])
                top=float(np.interp(xx,[v[0] for v in controls],[v[1] for v in controls]))
                if top>=bottom-6: continue
                yy=self.r.uniform(top+5,bottom)
                length=self.r.uniform(7,42)
                self.line([(xx,yy),(xx+length*.35,yy-3),(xx+length,yy+1)],
                          mix(color,PAPER,.23),.65,self.r.randint(20,65))
            self.c.restore()
        if snow:
            for j,(x,y) in enumerate(controls[1:-1],1):
                if y < controls[j-1][1] and y < controls[j+1][1]:
                    lx,ly=controls[j-1]; rx,ry=controls[j+1]
                    t=min(.5,105/max(ry-y,ly-y,1))
                    self.poly([(x,y),(x+(rx-x)*t,y+(ry-y)*t),
                               (x+35,y+76),(x+22,y+62),(x+8,y+100),
                               (x-10,y+70),(x-32,y+84),
                               (x+(lx-x)*t,y+(ly-y)*t)],"#e6e5d9")
        return shape

    def water(self, horizon=500, top="#789ca0", bottom="#244f5b", light=None):
        self.grad([top,bottom],horizon,H)
        if light:
            x=light
            for j in range(75):
                yy=horizon+4+j*5.5
                widen=10+(yy-horizon)*.23
                xx=x+self.r.uniform(-widen*.55,widen*.55)
                self.line([(xx-self.r.uniform(6,widen),yy),
                           (xx+self.r.uniform(6,widen),yy)],"#e4be84",self.r.uniform(1,3),self.r.randint(35,110))
        for j in range(270):
            y=self.r.uniform(horizon+7,H)
            x=self.r.uniform(-40,W)
            length=self.r.uniform(8,65)*(0.2+(y-horizon)/(H-horizon))
            self.line([(x,y),(x+length,y)],mix(top,PAPER,.35),self.r.uniform(.5,1.3),self.r.randint(18,60))

    def gull(self, x, y, size=10, color=INK, alpha=255):
        self.path([("M",x-size,y+size*.15),("Q",x-size*.45,y-size*.4,x,y),
                   ("Q",x+size*.45,y-size*.4,x+size,y+size*.15)],color,alpha,1.2)

    def boat(self, x, y, scale=1, sail=True, facing=1):
        self.c.save(); self.c.translate(x,y); self.c.scale(scale*facing,scale)
        self.ellipse(5,13,133,8,"#173c48",100)
        # The hull is built from translucent, slightly irregular wooden strakes.
        self.path([("M",-127,-7),("Q",-13,9,126,-15),("L",101,18),
                   ("Q",5,42,-99,17),("Z",)],"#263b3b")
        self.path([("M",-121,-5),("Q",0,13,120,-12),("L",109,0),
                   ("Q",0,22,-113,6),("Z",)],"#b9784b")
        for yy in (4,10,16):
            self.path([("M",-105,yy),("Q",0,yy+22,106,yy-6)],"#d09b64",155,1)
        self.line([(-119,-7),(-12,0),(122,-15)],"#ddbf8b",2)
        self.rect(-21,-42,3,45,"#a18c65")
        self.rect(-35,-34,40,23,"#293e3b")
        self.line([(-40,-36),(11,-36)],"#d5b97c",3)
        self.line([(9,-11),(4,-331)],"#333c35",3.5)
        self.line([(8,-331),(-108,-24)],"#cbbd93",.9)
        self.line([(8,-331),(117,-26)],"#d0bf94",.8)
        if sail:
            sail_shape=self.path([("M",9,-318),("Q",97,-226,113,-48),
                       ("Q",66,-30,12,-38),("Z",)],"#e7d7af")
            self.c.save(); self.c.clipPath(sail_shape)
            for j in range(36):
                xx=12+j*3
                self.path([("M",xx-5,-315),("C",xx+12,-240,xx+22,-122,xx+5,-35)],
                          "#f8eed2" if j%3 else "#bba980",self.r.randint(10,35),self.r.uniform(.5,2.0))
            self.c.restore()
            self.path([("M",6,-297),("Q",-40,-193,-86,-61),
                       ("Q",-33,-50,5,-43),("Z",)],"#cbbd99")
            self.path([("M",17,-306),("Q",60,-174,105,-52),
                       ("Q",75,-35,55,-35),("Q",48,-168,17,-306),("Z",)],"#f1e6c8",130)
            for t in (.22,.43,.64,.83):
                yy=-318+270*t
                end=9+103*(t**.68)
                self.path([("M",13,yy),("Q",end*.65,yy+13,end-3,yy+3)],"#a99671",90,.8)
                for q in range(5):
                    xx=18+(end-24)*q/5
                    self.line([(xx,yy+6),(xx+1,yy+8)],"#ab9875",.5,130)
            self.path([("M",8,-293),("Q",-37,-142,-84,-62)],"#f1e2ba",190,1)
        self.poly([(5,-330),(35,-324),(5,-317)],"#ac6549")
        for yy in (-310,-246,-180,-105):
            self.ellipse(7,yy,2.8,2.8,"#b7a37c",210,1)
        self.path([("M",-71,-1),("Q",-48,-18,-29,-3)],"#e1c69a",180,1)
        for xx in (-83,-49,33,73,96):
            self.ellipse(xx,9-(xx/50)**2,1,1,"#e4ba7a",220)
        # A coil of rope and a folded canvas bag on the deck.
        for rr in (11,8,5): self.ellipse(54,-5,rr,rr*.24,"#ccb486",180,.8)
        self.poly([(70,-10),(74,-21),(89,-19),(94,-10)],"#a99772")
        self.line([(77,-19),(84,-23),(88,-18)],"#e1c697",.7)
        self.c.restore()

    def pine(self, x, y, scale=1, color=INK, lean=-.22, sparse=False):
        self.c.save(); self.c.translate(x,y); self.c.scale(scale,scale)
        # An old coastal black pine.  Branches are deliberately asymmetrical;
        # dense irregular needle clouds sit above the crooked, exposed timber.
        self.path([("M",-12,6),("C",0,-77,-22,-128,-8,-180),
                   ("C",7,-238,lean*163-12,-284,lean*157,-324),
                   ("Q",lean*174,-357,lean*210,-390),
                   ("L",lean*210+6,-388),("Q",lean*175+7,-352,lean*157+9,-324),
                   ("C",lean*163+4,-280,28,-236,8,-180),
                   ("C",-4,-125,20,-70,10,5),("Z",)],color)

        def crown(cx,cy,rx,ry):
            self.ellipse(cx,cy,rx*.84,ry*.78,color)
            for q in range(24):
                a=self.r.uniform(0,TAU); r=math.sqrt(self.r.random())
                xx=cx+math.cos(a)*rx*r; yy=cy+math.sin(a)*ry*r
                rr=self.r.uniform(3.2,8.5)
                shade=mix(color,PAPER,self.r.uniform(.01,.095) if yy<cy else .005)
                self.ellipse(xx,yy,rr*1.25,rr*.70,shade)
            for q in range(28):
                xx=cx+self.r.uniform(-rx,rx); yy=cy+self.r.uniform(-ry*.80,ry*.65)
                h=self.r.uniform(2,5)
                self.line([(xx,yy+2),(xx-2,yy-h)],mix(color,PAPER,.16),.6,145)
                if q%2==0: self.line([(xx,yy+2),(xx+2.6,yy-h*.6)],color,.6,190)

        limbs=[(-116,-1,116,-179),(-181,1,148,-226),(-230,-1,132,-287),
               (-285,1,113,-335),(-330,-1,81,-371)]
        if sparse: limbs=limbs[1:]
        for j,(yy,side,span,ey) in enumerate(limbs):
            cx=float(np.interp(-yy,[0,100,180,240,300,390],
                               [0,-6,0,lean*65,lean*141,lean*210]))
            span*=self.r.uniform(.85,1.13)
            ex=cx+side*span
            ey+=self.r.uniform(-10,8)
            self.path([("M",cx,yy),("C",cx+side*span*.35,yy+9,
                       ex-side*span*.16,ey+23,ex,ey)],color,255,4.0 if j<2 else 2.8)
            self.path([("M",cx+side*span*.38,yy-5),
                       ("Q",cx+side*span*.41,ey-14,cx+side*span*.66,ey-22)],color,255,2)
            crown(ex,ey-7,span*.40,self.r.uniform(13,21))
            crown(cx+side*span*.61,ey-25,span*.26,self.r.uniform(11,18))
            if j%2==0:
                crown(ex+side*span*.25,ey-16,span*.22,12)
        crown(lean*210-4,-390,51,20)
        crown(lean*210+37,-374,34,15)
        self.path([("M",-4,0),("Q",3,-67,-9,-130),("Q",-14,-157,-3,-182),
                   ("Q",4,-224,lean*125,-273)],mix(color,"#c7aa7b",.34),145,1.0)
        for yy in range(-25,-230,-18):
            xx=lean*(-yy)*.20
            self.line([(xx-4,yy),(xx+3,yy-7)],mix(color,PAPER,.16),.7,120)
        self.c.restore()

    def grass(self, x, y, span=300, height=40, color=INK, count=80):
        for j in range(count):
            xx=x+self.r.uniform(-span/2,span/2)
            hh=height*self.r.uniform(.3,1)
            dx=self.r.uniform(-.45,.45)*hh
            self.path([("M",xx,y+self.r.uniform(-3,4)),
                       ("Q",xx+dx*.4,y-hh*.6,xx+dx,y-hh)],color,self.r.randint(110,240),self.r.uniform(.5,1.3))
            if j%6==0:
                self.line([(xx+dx,y-hh),(xx+dx-4,y-hh+9)],color,1)
                self.line([(xx+dx,y-hh),(xx+dx+5,y-hh+6)],color,1)

    def house(self, x, y, w=130, h=100, wall="#c0b69a", roof="#354b4e", lit=False, detail=True):
        # Front and narrow side, asymmetrical eaves and hand cut tiled roof.
        self.poly([(x,y),(x+w,y),(x+w,y+h),(x,y+h)],wall)
        self.poly([(x+w,y),(x+w+w*.23,y-19),(x+w+w*.23,y+h-10),(x+w,y+h)],mix(wall,INK,.28))
        self.poly([(x-11,y+3),(x+w*.46,y-h*.43),(x+w+12,y+4)],roof)
        self.poly([(x+w*.46,y-h*.43),(x+w*.71,y-h*.54),(x+w+w*.31,y-15),(x+w+12,y+4)],mix(roof,PAPER,.10))
        self.line([(x-11,y+4),(x+w+12,y+4),(x+w+w*.31,y-15)],mix(roof,CREAM,.22),2)
        if detail:
            for yy in range(int(y-h*.30),int(y),6):
                t=(y-yy)/(h*.43)
                self.line([(x+w*.46*t,yy),(x+w*(1-.46*t),yy)],mix(roof,PAPER,.20),.6,130)
            for xx in range(int(x+8),int(x+w),13):
                self.line([(xx,y+8),(xx,y+h-5)],mix(wall,INK,.18),.6,140)
            self.line([(x+3,y+12),(x+w-2,y+12)],mix(wall,roof,.40),3)
            self.line([(x+3,y+12),(x+3,y+h-2)],mix(wall,roof,.30),3)
            self.line([(x+w-3,y+12),(x+w-3,y+h-2)],mix(wall,roof,.30),3)
            for j in range(6):
                tx=x+w*.08+j*w*.15
                self.line([(x+w*.46+(tx-(x+w*.46))*.35,y-h*.28),(tx,y-1)],
                          mix(roof,INK,.27),.7,170)
        self.rect(x+w*.41,y+h*.38,w*.22,h*.62,mix(wall,INK,.65))
        for j in range(1,4):
            xx=x+w*.41+w*.22*j/4
            self.line([(xx,y+h*.40),(xx,y+h-2)],mix(wall,INK,.33),.6,190)
        for xx in (x+w*.12,x+w*.72):
            ww=w*.17; hh=h*.27; yy=y+h*.28
            self.rect(xx-3,yy-3,ww+6,hh+6,roof)
            self.rect(xx,yy,ww,hh,"#efc879" if lit else "#537078")
            if lit: self.glow(xx+ww/2,yy+hh/2,ww*2.8,"#e5ad59",60)
            self.line([(xx+ww/2,yy),(xx+ww/2,yy+hh)],roof,1)
        self.line([(x-3,y+h),(x+w+4,y+h)],roof,3)

    def finish(self):
        img = self.surf.makeImageSnapshot().toarray(colorType=skia.ColorType.kRGBA_8888_ColorType)
        arr = img[:,:,:3].astype(np.float32)
        rng = np.random.default_rng(90921+self.number*313)
        # Quiet cellulose structure, fine photographic grain, and a slight edge falloff.
        noise = rng.normal(0,1.75,(H,W)).astype(np.float32)
        low=np.zeros((H,W),np.float32)
        for cell,amp in ((9,1.0),(36,.9),(120,.55)):
            grid=rng.normal(0,1,(max(3,H//cell),max(3,W//cell))).astype(np.float32)
            layer=np.array(Image.fromarray(grid).resize((W,H),Image.Resampling.BICUBIC))
            low+=layer*amp
        fibers=gaussian_filter(rng.normal(0,1,(H,W)).astype(np.float32),(.45,3.0))
        yy,xx = np.mgrid[0:H,0:W]
        edge=((xx-W/2)/(W*.72))**2+((yy-H/2)/(H*.86))**2
        arr += noise[:,:,None] + low[:,:,None] + fibers[:,:,None]*1.6 - edge[:,:,None]*2.2
        # A faint warm paper cast keeps negative space from feeling digitally flat.
        arr[:,:,0] += .30; arr[:,:,2] -= .35
        return Image.fromarray(np.uint8(np.clip(arr,0,255)))


def mountains(s, horizon=500, warm=False):
    s.ridge([(-40,490),(145,345),(240,380),(455,217),(655,375),
             (795,291),(950,418),(1140,269),(1480,455)],"#9caeaa" if not warm else "#b5a99b",horizon+20,True)
    s.ridge([(-30,490),(176,434),(310,476),(523,373),(714,458),
             (942,396),(1140,472),(1300,389),(1480,457)],"#6e9093" if not warm else "#8c9690",horizon+28,True)
    s.ridge([(-40,528),(177,482),(410,536),(665,483),(934,523),
             (1165,470),(1490,534)],"#426b77",horizon+43)


def scene01(s):
    """The opening letter: a whole mountain country, seen across quiet water."""
    s.sky("#8ba6a8","#dfd9bd")
    s.glow(1105,241,350,"#f6e1b3",42)
    s.cloud(214,197,.85,"#e7e2cd",100)
    s.cloud(1148,122,.95,"#d6d9c6",110)
    s.ridge([(-50,572),(129,450),(324,487),(582,290),(663,313),
             (811,189),(925,285),(1057,266),(1330,472),(1480,445)],"#9fb3ad",623,True)
    s.ridge([(-50,571),(158,490),(307,531),(487,440),(670,520),
             (842,373),(1010,476),(1171,439),(1480,560)],"#78999b",638,True)
    s.ridge([(-30,616),(187,555),(367,601),(581,541),(826,603),
             (1034,526),(1268,591),(1480,550)],"#527e89",662,True)
    s.water(617,"#9fb8b0","#3b6673")
    s.cloud(797,565,1.40,"#cdd3bd",80)
    s.poly([(0,681),(104,627),(189,641),(258,680),(361,728),(419,778),
            (341,831),(126,880),(0,900)],"#385f63")
    s.poly([(0,734),(140,692),(220,733),(343,763),(269,796),(0,849)],"#526e65")
    s.line([(209,682),(289,721),(363,740)],"#8fa08a",1.2,125)
    s.pine(109,731,.80,"#294e54",.23,True)
    s.pine(27,747,1.16,"#294c52",.26,True)
    s.boat(921,713,.34)
    s.poly([(1230,900),(1291,859),(1368,841),(1440,822),(1440,900)],"#30535a")
    s.grass(1375,888,225,72,"#506d5f",75)
    s.gull(701,347,8,"#576e6d",170); s.gull(729,335,6,"#576e6d",170)


def scene02(s):
    s.sky("#8fa6a3","#edd0a7",(1047,312,43))
    s.cloud(1080,237,.75,"#d8cdb8",100)
    s.ridge([(-30,503),(110,398),(217,423),(315,326),(518,451),
             (696,398),(839,470),(995,331),(1185,418),(1460,319)],"#a0aaa0",555,True)
    s.ridge([(-30,548),(198,486),(391,536),(544,471),(753,514),
             (933,485),(1190,531),(1460,469)],"#6e8a87",575)
    s.water(553,"#b4b5a0","#527c7a",1047)
    s.ridge([(-10,570),(60,548),(135,568),(206,591),(328,604),(402,650),(-10,697)],"#4c716a",715)
    for i in range(10):
        s.pine(30+i*23,594+i*2,s.r.uniform(.12,.23),"#415e57",-.2)
    s.boat(744,745,1.49,True,1)
    s.boat(1192,599,.26)
    s.line([(0,828),(325,814),(497,835),(748,832),(1040,870),(1440,853)],"#b4bb9c",1,85)
    s.poly([(1090,900),(1172,838),(1250,824),(1355,768),(1440,754),(1440,900)],"#34594f")
    s.grass(1353,837,260,92,"#405b45",110)
    for k in range(24):
        x=s.r.uniform(1190,1430); y=s.r.uniform(827,893)
        s.line([(x,y),(x-10,y-27)],"#89967a",1.2)
        s.ellipse(x-10,y-28,2.6,1.8,"#ded0a2",210)
    for j in range(7): s.gull(250+j*22,291+math.sin(j)*7,5,"#737b70",170)


def scene03(s):
    s.sky("#77969b","#e9ceb0",(1085,205,36))
    s.cloud(470,164,.9,"#e4dbca",120)
    s.ridge([(-40,438),(154,332),(301,409),(554,300),(738,425),(938,370),(1460,438)],"#a1b3ad",540,True)
    s.water(454,"#91aca8","#346b76",1060)
    s.ridge([(-20,534),(230,465),(440,495),(570,549),(617,635),(698,712),(648,900),(-20,900)],"#5c7770",H,True)
    # A cliffside settlement, with narrow stairs and terraced stone walls.
    s.path([("M",0,720),("C",180,640,365,688,516,620),("L",536,635),
            ("C",401,722,192,713,0,810),("Z",)],"#c1b494")
    for i in range(4):
        s.path([("M",0,762+i*24),("C",175,680+i*24,359,722+i*24,521,655+i*13)],"#344e4e",130,2)
    for x,y,w,h in [(36,548,124,88),(164,512,136,100),(303,537,106,90),
                    (122,646,157,117),(318,639,145,113),(25,771,170,120),
                    (480,568,84,79),(421,477,81,61)]:
        s.house(x,y,w,h,"#c3b695" if x%2 else "#d4c6a4","#3a5154",False)
    s.path([("M",276,900),("C",285,806,487,782,473,665),("L",490,664),
            ("C",513,808,320,834,330,900),("Z",)],"#d7c8a5")
    for j in range(13):
        yy=738+j*12
        xx=470-(yy-738)*.75
        s.line([(xx-29,yy),(xx+12,yy+7)],"#9e9b84",1)
    # A small two-storey coastal pavilion with swept tile eaves, a bell window,
    # dark cedar posts and a stone terrace. It is the town's unique landmark.
    s.rect(517,632,166,28,"#a9aa8f")
    for j in range(3):
        s.line([(519,639+j*8),(681,639+j*8)],"#6f8276",1)
        for k in range(5):
            xx=524+k*34+(j%2)*15
            s.line([(xx,633+j*8),(xx,639+j*8)],"#6f8276",.7)
    s.rect(544,538,111,96,"#c8b896")
    s.rect(558,474,80,69,"#cdbf9b")
    for xx in (547,594,649): s.rect(xx,543,5,89,"#4e5b50")
    for xx in (560,634): s.rect(xx,480,4,59,"#4e5b50")
    s.rect(570,492,54,39,"#3d5651")
    for xx in range(576,623,10): s.line([(xx,494),(xx,529)],"#9c9977",1)
    s.path([("M",520,481),("Q",563,478,592,434),("Q",621,474,676,479),
            ("L",669,490),("Q",602,484,527,494),("Z",)],"#354e50")
    s.path([("M",514,550),("Q",557,542,594,515),("Q",629,539,686,545),
            ("L",678,558),("Q",600,550,520,563),("Z",)],"#354e50")
    s.path([("M",520,550),("Q",601,543,681,548)],"#9b9d7c",210,1.4)
    s.path([("M",525,483),("Q",595,475,670,483)],"#8e9779",210,1.4)
    for j in range(9):
        xx=536+j*15
        s.path([("M",594+(xx-594)*.55,532),("Q",xx,548,xx,552)],"#6e8173",170,.8)
    s.line([(593,435),(593,419)],"#3d5450",3)
    s.ellipse(593,418,4,3,"#bba579")
    s.rect(549,607,104,5,"#4e5b50")
    for xx in range(550,652,12): s.line([(xx,592),(xx,617)],"#4e5b50",2)
    s.line([(544,591),(657,591)],"#4e5b50",3)
    s.pine(489,635,.49,"#314f4c",-.15)
    s.pine(68,564,.43,"#3a5b4f",-.24)
    s.boat(991,672,.54)
    s.boat(1266,534,.16)
    s.line([(743,803),(857,774),(955,785)],"#d3c4a3",1,70)
    s.gull(982,327,11,"#536969"); s.gull(1017,317,7,"#536969")
    # Quiet stone foreground and a copper street light.
    s.line([(547,885),(560,742),(591,735)],"#314c4d",4)
    s.path([("M",581,733),("Q",598,717,610,734),("Z",)],"#314c4d")
    s.ellipse(596,737,11,4,"#d7be85")


def scene04(s):
    s.sky("#819ca1","#ded7b8",(1149,184,38))
    s.cloud(417,169,1.2,"#e6e1cc",170)
    s.ridge([(-40,478),(141,356),(330,402),(529,275),(781,447),(1075,357),(1450,443)],"#9eafaa",540,True)
    s.water(505,"#a6b4a6","#537f85",1090)
    s.ridge([(-40,558),(160,460),(315,483),(427,563),(436,681),(253,900),(-40,900)],"#5f7c70",H,True)
    s.path([("M",-70,821),("C",201,724,401,731,635,732),
            ("C",934,730,1190,695,1490,586),("L",1490,682),
            ("C",1146,783,953,797,634,800),("C",356,799,150,806,-70,900),("Z",)],"#8d9783")
    # Arches let the lake's light show beneath the elegant curved viaduct.
    for x,y in [(470,778),(653,773),(836,764),(1019,742),(1198,702),(1366,652)]:
        s.path([("M",x-56,900),("L",x-56,y+49),("Q",x,y-15,x+56,y+49),
                ("L",x+56,900),("Z",)],"#587b7c")
        s.path([("M",x-64,900),("L",x-64,y+47),("Q",x,y-27,x+64,y+47),
                ("L",x+64,900)],"#adb096",255,5)
    # Track converges gently toward the right.
    for offset in (0,11):
        s.path([("M",-50,806+offset),("C",281,702+offset,577,749+offset,848,718+offset),
                ("C",1090,695+offset,1292,640+offset,1480,581+offset)],"#394f50",230,2)
    for j in range(60):
        x=-10+j*25; y=754-(((x-500)/900)**2)*108
        s.line([(x,y),(x+3,y+13)],"#4e5f54",1,190)
    # Vermilion local train: three separate cars, glazing, roof, undercarriage.
    for x,y in ((418,704),(550,706),(682,701)):
        s.rect(x,y-61,126,54,"#b36e4c")
        s.rect(x,y-65,126,8,"#3b5254")
        s.rect(x,y-18,126,6,"#e2c292")
        s.rect(x+4,y-7,118,6,"#344c50")
        for k in range(6):
            s.rect(x+9+k*19,y-49,14,24,"#344e55")
            s.line([(x+10+k*19,y-47),(x+21+k*19,y-47)],"#b5bbab",1)
        for xx in (x+23,x+101): s.ellipse(xx,y-1,7,5,"#263f45")
    s.poly([(808,640),(831,648),(836,691),(808,694)],"#c28758")
    s.rect(813,650,13,20,"#344e55")
    # Slender overhead lines add a lived-in rail landscape.
    for x,y in ((356,716),(868,709),(1215,631)):
        s.line([(x,y),(x,y-167),(x+55,y-160)],"#385558",2)
        s.line([(x-4,y-160),(x+58,y-160)],"#385558",1)
    s.path([("M",350,552),("Q",610,602,873,548),("Q",1040,563,1217,469)],"#4c6463",190,1)
    s.poly([(0,869),(119,811),(238,851),(354,900),(0,900)],"#2e5652")
    s.pine(85,839,.97,"#2c5150",.2)
    s.grass(200,898,300,60,"#36594d",90)


def scene05(s):
    s.sky("#9aa9a1","#e9d9b6")
    s.glow(1060,250,270,"#f3deaf",48)
    s.cloud(430,210,1.0,"#e7dfc9",140)
    s.ridge([(-20,540),(230,420),(423,497),(688,371),(931,503),(1182,430),(1480,518)],"#a6b4a7",650,True)
    s.water(552,"#b4beb0","#7b9b94",1026)
    s.poly([(0,708),(189,666),(384,679),(565,730),(745,791),(944,817),(1202,836),(1440,878),(1440,900),(0,900)],"#b3ad79")
    s.poly([(0,761),(265,711),(495,756),(648,800),(835,843),(1007,900),(0,900)],"#7f8b62")
    s.path([("M",398,900),("C",505,836,714,860,812,803),
            ("C",889,757,844,733,930,700),("L",944,706),
            ("C",864,756,945,770,844,836),("C",740,903,575,873,527,900),("Z",)],"#d6c8a0")
    s.pine(530,798,1.48,"#3d5549",.32)
    # Fine warm bark and a shaded bench under the crown.
    s.poly([(654,787),(789,784),(796,794),(661,799)],"#665c45")
    s.line([(668,795),(665,823)],"#40554a",4)
    s.line([(783,792),(783,817)],"#40554a",4)
    s.rect(655,764,137,13,"#8b7750")
    s.line([(663,765),(661,791)],"#40554a",3)
    s.line([(785,764),(786,789)],"#40554a",3)
    for j in range(120):
        x=s.r.uniform(0,W); y=s.r.uniform(788,900)
        s.line([(x,y),(x+s.r.uniform(-4,8),y-s.r.uniform(7,22))],"#c2b985",.7,s.r.randint(80,190))
        if j%9==0: s.ellipse(x+2,y-13,2.3,1.4,"#e7d5a2")
    s.gull(975,369,7,"#68796b"); s.gull(1004,357,6,"#68796b")


def scene06(s):
    s.sky("#65848d","#d6cbb4",(1040,217,39))
    s.cloud(257,204,.7,"#d6d5c7",140)
    s.cloud(1209,330,1.0,"#c7cbc0",110)
    s.ridge([(-80,680),(214,474),(396,548),(750,166),(1033,513),(1202,425),(1510,644)],"#7f9b9f",840,True,True)
    # Snow fields: uneven ink-cut edges and bright eastern faces.
    s.poly([(750,166),(883,327),(925,418),(886,397),(856,363),(834,390),
            (792,315),(774,343),(753,265),(716,319),(689,304),(671,339),
            (649,328),(591,392)],"#ede9d9")
    s.poly([(750,166),(792,315),(774,343),(753,265),(716,319),(725,273),(700,278)],"#c3d2cf")
    s.poly([(750,166),(883,327),(925,418),(885,387),(844,310),(810,279)],"#e3ceac")
    s.line([(748,179),(770,234),(767,261),(801,315),(815,363)],"#aebec0",1.5)
    s.line([(733,253),(716,302),(696,327)],"#8ca6aa",1.2,130)
    # Knife-cut rock ribs below the receding snowline.
    for j in range(11):
        t=j/10; xx=611+t*292; yy=379-68*math.sin(t*math.pi)
        dx=(xx-750)*.43
        s.path([("M",xx,yy),("C",xx+dx*.25,yy+48,xx+dx,yy+102,xx+dx*.7,yy+154),
                ("L",xx+dx*.7+8,yy+146),("Q",xx+10,yy+67,xx+5,yy+27),("Z",)],
               "#526f7b",45+j%4*10)
        for k in range(4):
            y0=yy+27+k*23; x0=xx+dx*(k/8)
            s.line([(x0,y0),(x0+19,y0+12),(x0+34,y0+15)],"#d6d8c9",.8,70)
    s.ridge([(-40,693),(132,604),(284,675),(433,581),(597,736),(795,652),(1093,746),(1262,611),(1480,673)],"#547984",870,True,True)
    s.ridge([(-30,808),(204,733),(406,796),(597,751),(801,844),(1035,774),(1231,816),(1480,749)],"#375f6b",H,True)
    s.poly([(0,842),(281,795),(410,817),(572,899),(0,900)],"#d4dad0")
    s.poly([(938,900),(1090,826),(1209,842),(1440,790),(1440,900)],"#aebdb6")
    for x,y,z in ((86,856,.63),(235,835,.41),(1232,886,.55),(1376,835,.69)):
        s.pine(x,y,z,"#284d58",-.1)
    # Tracks left in the snow disappear into the pass.
    for j in range(15):
        t=j/14; x=438-131*t; y=875-49*t
        s.ellipse(x,y,3.7*(1-t*.6),1.5,"#8da6a5",155)
        s.ellipse(x+9,y-5,3.7*(1-t*.6),1.5,"#8da6a5",155)


def scene07(s):
    s.sky("#748b94","#e8be93",(851,327,48))
    s.cloud(215,170,.9,"#d9d3c3",100)
    s.ridge([(-30,552),(149,421),(305,505),(490,357),(654,492),(875,408),(1121,517),(1337,416),(1480,510)],"#abb4ac",650,True)
    s.ridge([(-40,684),(116,492),(265,597),(457,440),(616,633),(784,520),(958,657),(1142,506),(1480,651)],"#6b8990",765,True)
    # A sea of low clouds, cut like bands in a woodblock.
    for x,y,scale,c in [(180,648,1.65,"#d9d7c3"),(693,689,2.0,"#e6d9bf"),
                         (1320,654,1.7,"#d6d7c2"),(141,769,1.9,"#c9d0bd"),
                         (994,790,2.0,"#ddd8bd")]:
        s.cloud(x,y,scale,c,255)
    s.poly([(0,900),(174,753),(284,699),(380,738),(461,900)],"#3c5e64")
    s.poly([(982,900),(1101,791),(1215,733),(1345,759),(1440,712),(1440,900)],"#395961")
    s.pine(1217,850,.84,"#294c55",-.28)
    s.pine(1307,791,.49,"#31545b",-.25)
    s.pine(252,773,.36,"#2c5158",.2)
    # One tiny roof makes the depth of the cloud country legible.
    s.house(379,715,45,29,"#a3997b","#344e53",True,False)
    for j in range(9):
        x=s.r.uniform(200,1160); y=s.r.uniform(784,844)
        s.line([(x,y),(x+130,y+1)],"#f0dfbb",1,75)


def scene08(s):
    s.sky("#7c9b9e","#e5ddc3",(1021,232,32))
    s.cloud(317,244,1.4,"#eee7d2",175)
    s.cloud(1157,385,.9,"#d8dcca",115)
    s.ridge([(-30,632),(193,555),(347,610),(540,499),(773,625),(1034,550),(1460,611)],"#9ab0a7",697,True)
    s.water(632,"#a1b9af","#5c9293",1040)
    s.poly([(0,749),(173,712),(335,727),(482,791),(637,855),(826,900),(0,900)],"#748c68")
    s.poly([(0,814),(213,760),(386,798),(556,889),(0,900)],"#4d6d56")
    # A red paper kite, off centre, line sweeping back to the grass.
    s.poly([(731,192),(784,242),(756,299),(704,249)],"#ba7859")
    s.poly([(731,192),(756,299),(737,249)],"#d3a077")
    s.line([(731,192),(756,299)],"#edd5a9",.9)
    s.line([(704,249),(784,242)],"#e8d0a3",.9)
    s.path([("M",751,299),("C",772,324,724,333,756,361),
            ("C",794,391,765,421,786,447)],"#a1785c",210,1)
    for x,y in [(755,328),(752,360),(778,402)]:
        s.poly([(x,y),(x-11,y-5),(x-10,y+8)],"#c5966b")
        s.poly([(x,y),(x+11,y-3),(x+9,y+9)],"#c5966b")
    s.path([("M",739,248),("C",611,455,653,620,417,807)],"#596b59",160,.8)
    for x,y,z in [(420,326,12),(457,309,10),(494,323,8),(1128,413,10),(1163,396,8)]:
        s.gull(x,y,z,"#3d5e61",210)
    s.grass(194,828,430,116,"#405e4b",160)
    s.grass(527,893,350,86,"#4f7157",100)
    for k in range(22):
        x=s.r.uniform(25,525); y=s.r.uniform(799,900)
        s.line([(x,y),(x+11,y-39)],"#aeb285",1)
        s.ellipse(x+11,y-40,3.0,1.4,"#d9c99a",220)


def scene09(s):
    s.sky("#8f9f9c","#d9cbb0")
    s.cloud(1184,287,1.15,"#d6d7c1",90)
    # Wind streaks, with large empty areas around them.
    for j in range(6):
        x=92+j*183; y=171+(j%3)*56
        s.path([("M",x,y),("C",x+110,y+20,x+148,y-12,x+260,y+2)],"#e8e1cc",90,1.3)
    s.ridge([(-40,638),(118,468),(272,590),(482,349),(730,582),(943,420),(1170,542),(1440,401)],"#9cacaa",710,True,True)
    s.ridge([(-40,754),(151,618),(351,719),(527,560),(751,736),(1034,603),(1225,710),(1480,589)],"#6e898b",850,True)
    s.poly([(0,900),(213,822),(375,769),(585,698),(750,656),(868,714),
            (1014,797),(1178,843),(1440,900)],"#4b6566")
    s.poly([(0,900),(373,806),(612,720),(750,656),(712,746),(896,900)],"#718277")
    s.poly([(750,656),(868,714),(927,783),(823,756),(798,698)],"#a29e7f")
    for j in range(38):
        x=s.r.uniform(380,1130); y=823+s.r.uniform(-30,68)
        s.line([(x,y),(x+21,y+4),(x+29,y+2)],"#b0ae8a",.8,95)
    s.pine(1190,871,1.16,"#304e53",-.91,True)
    s.pine(1372,866,.75,"#35535a",-.86,True)
    # Weathered summit pole and a few faded prayer pennants.
    s.line([(753,664),(742,475)],"#5b5b4c",4)
    s.line([(743,488),(847,518),(958,526),(1092,536)],"#5b6659",1.2)
    for j in range(8):
        x=759+j*40; y=491+min(j*7,43)
        col=["#b67c5d","#cfbd8a","#738f88","#969c7c"][j%4]
        s.poly([(x,y),(x+27,y+7),(x+23,y+34),(x-3,y+23)],col)
    # A small pair of walking poles and a backpack suggest an arrival, without people.
    s.path([("M",670,675),("Q",656,645,674,636),("L",692,639),("Q",709,653,700,680),("Z",)],"#a97550")
    s.line([(663,678),(644,621)],"#344d50",2)
    s.line([(651,679),(630,627)],"#344d50",2)
    s.grass(399,838,270,50,"#3c5652",75)


def scene10(s):
    s.sky("#385967","#a4a997",(1054,272,32))
    s.cloud(331,251,1.0,"#a7b3a6",80)
    s.ridge([(-40,561),(158,390),(348,489),(567,309),(854,545),(1138,382),(1480,569)],"#6c878a",633,True)
    s.water(562,"#6d8c8c","#274b5a",1054)
    s.poly([(0,796),(186,685),(363,652),(591,703),(798,758),(1010,793),(1440,843),(1440,900),(0,900)],"#365654")
    s.poly([(0,857),(233,774),(451,767),(612,819),(763,900),(0,900)],"#485f50")
    # Deep eaves, amber windows and a stone foundation.
    s.house(499,570,270,189,"#8d886a","#263f47",True)
    s.rect(518,748,248,19,"#344b49")
    for j in range(5):
        s.line([(511,765+j*9),(781,765+j*9)],"#7f8370",1.3,170)
    s.rect(698,500,24,49,"#777a66")
    s.path([("M",706,498),("C",670,451,746,434,711,389),
            ("C",685,361,728,328,702,293)],"#a7b3a3",80,13)
    s.path([("M",614,900),("C",632,837,701,819,700,764),("L",727,764),
            ("C",728,820,679,859,690,900),("Z",)],"#9b9576")
    for j in range(18):
        t=j/17; x=647+50*t; y=891-118*t
        s.ellipse(x,y,9-4*t,2.0,"#c0ae80",150)
    s.pine(212,815,1.22,"#23454c",-.13)
    s.pine(1137,851,1.65,"#22464d",-.11)
    s.pine(1288,849,1.1,"#294b51",-.08)
    s.glow(631,674,230,"#d9a25c",25)
    for j in range(17):
        x=s.r.uniform(310,946); y=s.r.uniform(782,880)
        s.ellipse(x,y,1.2,1.2,"#e3c38a",s.r.randint(80,220))


def scene11(s):
    s.sky("#294b5e","#849b9d")
    s.ridge([(-30,562),(128,451),(339,514),(578,393),(846,521),(1043,455),(1450,522)],"#62818a",605,True)
    s.ridge([(-20,595),(205,554),(417,590),(592,550),(790,589),(1052,536),(1450,600)],"#416773",625)
    s.water(594,"#6d8a8f","#284c5b")
    s.ellipse(1134,220,25,25,"#ddd8bd")
    for j in range(45):
        x=s.r.uniform(70,1370); y=s.r.uniform(85,380)
        s.ellipse(x,y,.6,.6,"#e8dfc0",s.r.randint(80,180))
    s.poly([(0,795),(154,730),(336,727),(506,775),(753,793),(994,777),(1186,817),(1440,837),(1440,900),(0,900)],"#29464a")
    s.glow(765,768,278,"#d8874c",48)
    s.ellipse(759,833,183,27,"#8d6a4d",110)
    s.ellipse(758,813,98,19,"#2e3e3c")
    for j in range(15):
        a=j/15*TAU
        s.ellipse(759+math.cos(a)*87,810+math.sin(a)*17,12,6,"#778077")
    for x1,y1,x2,y2 in [(702,818,819,790),(706,790,814,819),(722,820,793,791)]:
        s.line([(x1,y1),(x2,y2)],"#705143",12)
        s.line([(x1,y1-3),(x2,y2-3)],"#b18454",2)
    # Flame silhouette, reflected warmth on the wood, floating embers.
    s.path([("M",719,800),("C",689,767,747,734,735,697),
            ("C",767,718,761,741,779,752),("C",805,724,786,697,806,676),
            ("C",814,714,846,745,817,780),("C",808,806,747,816,719,800),("Z",)],"#c77f49")
    s.path([("M",738,801),("C",725,780,752,762,753,735),
            ("C",784,753,765,775,789,774),("C",809,755,811,743,813,730),
            ("C",832,777,797,811,738,801),("Z",)],"#edbd6c")
    s.path([("M",756,800),("Q",769,775,772,767),("Q",786,783,791,800),("Z",)],"#f1dba0")
    for j in range(24):
        yy=s.r.uniform(570,774); xx=771+s.r.gauss(0,21)+(700-yy)*.12
        s.line([(xx,yy),(xx+2,yy-4)],"#e9b36c",1.4,s.r.randint(60,220))
    s.path([("M",787,704),("C",721,634,817,611,761,550),("C",723,508,762,478,751,455)],"#a6aca0",43,23)
    # Logs and an enamel mug, small human evidence without figures.
    s.line([(359,836),(557,822)],"#695b49",27)
    s.line([(369,830),(548,818)],"#9a8058",2)
    s.ellipse(359,836,10,14,"#b29568")
    s.line([(1034,834),(1218,864)],"#5b5549",24)
    s.ellipse(1217,864,10,13,"#9b825e")
    s.rect(556,800,18,21,"#b5b6a2")
    s.ellipse(565,800,9,3,"#d2cdb4")
    s.ellipse(580,809,7,6,"#b5b6a2",255,2)
    s.pine(91,784,1.25,"#203f49",.12)
    s.pine(1367,852,1.68,"#203f49",-.2)


def scene12(s):
    # An urban interlude: layers of windows and weathered indigo plaster.
    s.grad(["#344f5c","#6d827e"])
    s.rect(0,0,320,900,"#304c58")
    s.rect(1130,0,310,900,"#294551")
    s.rect(318,0,811,900,"#536d72")
    s.rect(331,0,21,900,"#75867d")
    s.rect(1101,0,29,900,"#284653")
    for yy in range(90,900,147):
        s.line([(352,yy),(1102,yy)],"#88948a",.9,60)
    for x in (413,654,895):
        for yy in (111,344,577):
            lit=(x,yy) in [(654,344),(895,111),(413,577),(895,577)]
            s.rect(x-13,yy-14,161,176,"#3a5158")
            s.rect(x-5,yy-5,145,157,"#c7a568" if lit else "#263f4c")
            if lit:
                s.glow(x+68,yy+75,170,"#d8b06b",32)
                s.rect(x-3,yy-3,68,152,"#d5b880",160)
                # Curtains: no repeated smiling silhouettes, just light and fabric.
                s.poly([(x,yy),(x+31,yy),(x+19,yy+147),(x+2,yy+151)],"#e2d3ab",190)
                s.poly([(x+105,yy),(x+134,yy),(x+134,yy+149),(x+119,yy+143)],"#bda379",190)
                for dx in (8,16,25,118,126):
                    s.line([(x+dx,yy+3),(x+dx-3,yy+144)],"#8d846d",.7,90)
            else:
                s.poly([(x,yy),(x+130,yy),(x+130,yy+50),(x,yy+74)],"#829894",45)
                s.line([(x+9,yy+18),(x+45,yy+18)],"#c7cbb3",1,90)
            s.rect(x+63,yy-4,6,159,"#354e55")
            s.rect(x-4,yy+70,141,6,"#354e55")
            s.rect(x-15,yy+151,165,8,"#8c9689")
            s.line([(x-13,yy+160),(x+145,yy+160)],"#243f4a",3)
    # A balcony around the central amber window, plant and warm table lamp.
    s.rect(635,494,192,9,"#283f49")
    for x in range(645,828,19): s.line([(x,458),(x,494)],"#293f49",2)
    s.line([(636,458),(827,458)],"#344a50",4)
    s.poly([(740,412),(755,383),(771,412)],"#e1c48c")
    s.line([(755,412),(755,433)],"#806b4e",2)
    s.ellipse(755,434,16,2,"#806b4e")
    s.rect(648,460,27,22,"#8e7053")
    for j in range(9):
        x=661+s.r.uniform(-18,18); y=440+s.r.uniform(-21,8)
        s.line([(661,461),(x,y)],"#3f594c",1.3)
        s.ellipse(x,y,8,3,"#4d6855")
    # Foreground utility wires, rain and reflected light along the alley.
    s.path([("M",-10,166),("Q",534,299,1450,186)],"#203c48",255,2)
    s.path([("M",-10,182),("Q",564,314,1450,202)],"#203c48",180,.8)
    s.rect(301,0,10,900,"#243f48")
    s.rect(1135,0,8,900,"#1e3b47")
    for j in range(160):
        x=s.r.uniform(0,W); y=s.r.uniform(0,H); ll=s.r.uniform(6,24)
        s.line([(x,y),(x-ll*.18,y+ll)],"#c3cec1",.7,s.r.randint(12,40))
    s.poly([(0,875),(301,829),(1136,832),(1440,878),(1440,900),(0,900)],"#213e49")
    for j in range(40):
        x=s.r.uniform(354,1098); y=s.r.uniform(853,898)
        s.line([(x,y),(x+s.r.uniform(3,45),y)],"#d1ab70",1,s.r.randint(25,85))


def scene13(s):
    # A morning on the edge of a fishing village.
    s.sky("#9ab1ac","#e8dec3")
    s.glow(1070,230,370,"#f0dfb3",50)
    s.ridge([(380,554),(617,462),(838,533),(1020,453),(1237,530),(1470,479)],"#9fb3aa",620,True)
    s.water(547,"#b5c2ac","#719b92",1030)
    s.rect(0,0,407,900,"#bbb59a")
    s.poly([(0,0),(408,0),(408,900),(357,900),(357,0)],"#a7a78d")
    s.poly([(0,0),(472,0),(431,124),(0,203)],"#344d4e")
    for k in range(18):
        s.line([(k*29,0),(k*29-91,168)],"#718177",.8,110)
    s.rect(84,291,183,399,"#4b625c")
    s.rect(95,300,160,384,"#7a846b")
    for x in range(103,252,14): s.line([(x,306),(x,684)],"#485e55",1,140)
    s.rect(111,322,128,143,"#405b59")
    s.rect(116,327,118,132,"#9ba99a")
    s.line([(175,327),(175,459)],"#455c55",4)
    s.line([(116,393),(234,393)],"#455c55",4)
    s.ellipse(226,513,4,4,"#d0b17c")
    s.poly([(0,730),(366,688),(595,738),(1073,814),(1440,833),(1440,900),(0,900)],"#c6bea0")
    s.poly([(0,767),(331,725),(531,761),(443,790),(0,845)],"#8b927b",90)
    s.line([(0,730),(366,688),(595,738),(1440,833)],"#a2a78b",3)
    for j in range(24):
        x=s.r.uniform(0,W); y=s.r.uniform(801,899)
        s.line([(x,y),(x+65,y-3)],"#8e9a85",.8,100)
    # Bicycle in warm wall shade: fine frame, spokes and a wicker basket.
    s.c.save(); s.c.translate(350,0)
    for x in (190,377):
        s.ellipse(x,756,61,61,"#3a5350",255,3)
        s.ellipse(x,756,55,55,"#858f75",255,1)
        for j in range(12):
            a=j/12*TAU
            s.line([(x,756),(x+55*math.cos(a),756+55*math.sin(a))],"#697b69",.6)
    s.line([(190,756),(253,668),(292,756),(190,756),(312,686),(377,756),(292,756)],"#566c62",4)
    s.line([(253,668),(245,643),(226,644)],"#344d4b",4)
    s.line([(312,686),(326,634),(346,628)],"#344d4b",3)
    s.ellipse(292,756,14,14,"#52695c",255,2)
    s.line([(292,756),(308,765),(319,765)],"#344d4b",2)
    s.poly([(341,626),(396,624),(389,667),(346,670)],"#ab9269")
    for k in range(6): s.line([(347+k*8,630),(350+k*7,665)],"#7b795c",.9)
    for k in range(4): s.line([(345,634+k*9),(393,633+k*9)],"#d0b88c",1)
    s.c.restore()
    # Terracotta pot, a linen cloth and two cups on a low outdoor table.
    s.c.save(); s.c.translate(330,0)
    s.rect(523,755,188,11,"#7f8065")
    s.line([(541,765),(528,841)],"#576c5c",5)
    s.line([(691,765),(703,850)],"#576c5c",5)
    s.poly([(590,754),(645,754),(648,800),(606,806)],"#e6d8b3")
    s.ellipse(562,750,16,4,"#d9d4b5")
    s.rect(552,733,22,17,"#ded9bc")
    s.ellipse(563,733,11,3,"#f0e4c5")
    s.ellipse(563,734,8,2,"#6b7159")
    s.ellipse(580,741,7,6,"#ddd5b4",255,2)
    s.c.restore()
    s.rect(306,690,45,51,"#9c7b57")
    s.ellipse(328,690,26,7,"#bc9b6b")
    for j in range(13):
        x=328+s.r.uniform(-34,34); y=652+s.r.uniform(-49,21)
        s.line([(328,690),(x,y)],"#516b50",1.6)
        s.ellipse(x,y,11,4,"#617b58")
    s.boat(1125,664,.32,False)
    s.gull(909,367,9,"#5e7469"); s.gull(939,357,7,"#5e7469")


def scene14(s):
    s.sky("#7b8b91","#dfa87f",(720,474,63))
    s.glow(720,459,300,"#efc092",70)
    # Monumental layered evening clouds, from cool ink to copper-lit cuts.
    s.cloud(277,210,1.45,"#536d79",235)
    s.cloud(1044,284,1.8,"#607b82",235)
    s.cloud(1215,170,1.0,"#74868a",205)
    s.cloud(148,315,1.0,"#a2988d",205)
    s.path([("M",15,321),("C",242,340,336,278,511,294),("C",660,307,735,343,875,326)],"#dcb08c",150,3)
    s.path([("M",756,368),("C",927,380,1171,332,1432,352)],"#e5b78d",180,4)
    s.ridge([(-30,580),(143,536),(353,573),(575,533),(794,571),(1071,515),(1450,577)],"#708786",625)
    s.water(590,"#a9a591","#3f7079",720)
    s.poly([(0,768),(199,737),(326,774),(446,834),(593,900),(0,900)],"#2a505a")
    s.poly([(1100,900),(1214,832),(1317,801),(1440,771),(1440,900)],"#335961")
    s.boat(1038,697,.42,True)
    s.pine(1324,878,.94,"#244852",-.38,True)
    s.grass(1374,899,180,58,"#345452",60)
    for j in range(8): s.gull(323+j*21,444+math.sin(j*.8)*12,5,"#4b6266",180)


def scene15(s):
    s.sky("#1f3d52","#3c6371")
    for j in range(85):
        x=s.r.uniform(70,1370); y=s.r.uniform(50,470)
        s.ellipse(x,y,s.r.uniform(.4,.85),s.r.uniform(.4,.85),"#d4d4ba",s.r.randint(55,150))
    # Sparse hand-drawn chrysanthemum firework blooms with falling tips.
    for cx,cy,rad,col,n in [(710,280,152,"#ddb77c",72),(1049,404,88,"#ca9a76",46),(388,428,65,"#a9c5bb",40)]:
        s.glow(cx,cy,rad*1.65,col,19)
        for j in range(n):
            a=j/n*TAU+s.r.uniform(-.018,.018)
            rr=rad*s.r.uniform(.83,1.08)
            start=s.r.uniform(.14,.27)
            pts=[]
            for k in range(13):
                t=start+(1-start)*k/12
                x=cx+math.cos(a)*rr*t
                y=cy+math.sin(a)*rr*t+rr*.18*t*t
                pts.append((x,y))
            s.line(pts,col,s.r.uniform(.7,1.4),s.r.randint(110,230))
            ex,ey=pts[-1]
            s.ellipse(ex,ey,1.3,1.3,"#e8cba0",225)
            if j%3==0: s.ellipse(ex,ey+5+s.r.uniform(0,8),.6,.6,col,150)
        for j in range(10):
            a=s.r.uniform(0,TAU); r=s.r.uniform(5,23)
            s.ellipse(cx+math.cos(a)*r,cy+math.sin(a)*r,1,1,col,200)
    s.path([("M",710,702),("Q",704,510,710,449)],"#b0a189",70,1)
    s.ridge([(-40,652),(145,570),(358,642),(596,561),(812,645),(1081,573),(1460,643)],"#2b5263",700)
    s.water(655,"#466c76","#203f55")
    for j in range(60):
        x=712+s.r.uniform(-30,30)*(j/20+.2); y=672+j*3
        s.line([(x-s.r.uniform(3,16),y),(x+s.r.uniform(3,16),y)],"#cfa974",s.r.uniform(.6,1.8),s.r.randint(25,95))
    s.poly([(0,790),(179,764),(334,778),(486,840),(773,860),(1060,821),(1263,776),(1440,787),(1440,900),(0,900)],"#213d4c")
    for x,y,w,h in [(31,742,108,78),(150,724,84,65),(246,757,128,78),
                    (1025,775,108,75),(1146,739,125,91),(1293,715,114,100)]:
        s.house(x,y,w,h,"#4f625e","#263d4b",True,False)
    # Lantern string, low and intimate, against the broad night sky.
    s.path([("M",410,767),("Q",715,854,998,764)],"#364d54",255,2)
    for j in range(13):
        x=426+j*45; t=(x-410)/588; y=767+87*2*t*(1-t)
        s.ellipse(x,y+10,6,8,"#cda36d")
        s.line([(x,y+3),(x,y+17)],"#efd3a0",.8,170)
    s.boat(833,724,.27,False)


def scene16(s):
    s.sky("#254658","#607f86")
    # Exact centre is intentional: this disc anchors the circular transition.
    s.glow(720,450,156,"#d8d9bc",34)
    s.ellipse(720,450,90,90,"#e6e4c9")
    s.ellipse(697,426,26,20,"#b9c6b9",26)
    s.ellipse(750,466,31,26,"#b9c6b9",24)
    s.ellipse(687,469,10,14,"#b9c6b9",20)
    for j in range(60):
        x=s.r.uniform(55,1385); y=s.r.uniform(55,356)
        s.ellipse(x,y,s.r.uniform(.4,.9),s.r.uniform(.4,.9),"#d5dfcd",s.r.randint(55,130))
    s.ridge([(-40,666),(122,575),(335,644),(537,564),(724,638),(1027,553),(1242,635),(1480,551)],"#416571",708,True)
    s.water(668,"#6b8788","#254d5d",720)
    # Silver reflection uses cream rather than the warm sunset defaults.
    for j in range(43):
        yy=677+j*4.5; w=15+j*1.3
        x=720+s.r.uniform(-w*.4,w*.4)
        s.line([(x-w*.55,yy),(x+w*.55,yy)],"#c7d0ba",s.r.uniform(.7,2),s.r.randint(28,120))
    s.poly([(0,831),(194,789),(379,822),(515,900),(0,900)],"#1d414f")
    s.poly([(1050,900),(1208,841),(1317,829),(1440,803),(1440,900)],"#203f4b")
    s.pine(65,826,1.67,"#1d3b49",.20,True)
    s.pine(1375,858,1.49,"#1b3d4b",-.24,True)
    s.boat(989,746,.24,False)


def blossom_tree(s, x, y, scale=1, season="spring", outside=False):
    colors={"spring":["#d6b8a5","#e6ceba","#e9d8c1","#c7a99b"],
            "summer":["#597d66","#779278","#829d7e","#496d60"],
            "autumn":["#b47d4f","#c4965b","#d0ac6c","#936e4c"],
            "winter":["#a7b6ad","#dce0ce","#b6c6bb"]}[season]
    s.c.save(); s.c.translate(x,y); s.c.scale(scale,scale)
    col="#526655" if season!="winter" else "#6c7a6e"
    s.path([("M",-15,4),("Q",-10,-134,6,-273),("L",14,-279),
            ("Q",5,-120,12,5),("Z",)],col)
    branches=[(3,-179,-83,-294), (7,-215,79,-338), (5,-255,-27,-387),
              (-4,-118,-119,-223),(5,-145,126,-244)]
    for ax,ay,bx,by in branches:
        s.path([("M",ax,ay),("Q",bx*.7,ay-35,bx,by)],col,255,4)
        s.line([(bx*.55,ay+(by-ay)*.5),(bx*.9-25,by-17)],col,2)
    if season=="winter":
        for ax,ay,bx,by in branches:
            s.path([("M",ax,ay-3),("Q",bx*.7,ay-39,bx,by-3)],"#e2e4d5",240,3)
    else:
        for j in range(230 if not outside else 135):
            a=s.r.uniform(0,TAU); rad=math.sqrt(s.r.random())
            xx=math.cos(a)*163*rad; yy=-273+math.sin(a)*119*rad
            if yy < -298 and abs(xx)>125: continue
            c=s.r.choice(colors); rr=s.r.uniform(4,13)
            if season=="spring":
                s.ellipse(xx,yy,rr,rr*.66,c,s.r.randint(145,235))
                if j%7==0: s.ellipse(xx+2,yy+1,1.3,1.3,"#b99783",150)
            else:
                s.poly([(xx-rr,yy),(xx-rr*.3,yy-rr*.7),(xx+rr,yy-rr*.2),
                        (xx+rr*.7,yy+rr*.6),(xx-rr*.5,yy+rr*.6)],c,s.r.randint(160,250))
    s.c.restore()


def cat(s, x, y, scale=1, color="#263f40", pose=0):
    s.c.save(); s.c.translate(x,y); s.c.scale(scale,scale)
    # A long, quiet silhouette; two pointed ears, slim neck, neatly tucked paws.
    s.path([("M",-42,0),("C",-47,-39,-36,-78,-24,-98),
            ("C",-30,-114,-30,-126,-27,-137),("L",-11,-127),
            ("Q",3,-133,17,-127),("L",30,-138),("L",33,-112),
            ("Q",39,-94,23,-83),("C",30,-54,46,-28,38,-1),("Z",)],color)
    s.path([("M",-33,-6),("C",-61,0,-87,2,-111,-13),
            ("C",-121,-19,-124,-18,-122,-11),
            ("C",-111,13,-69,17,-36,5),("Z",)],color)
    s.line([(-15,-4),(11,-4)],mix(color,PAPER,.20),1,110)
    s.line([(13,-103),(29,-108)],mix(color,PAPER,.20),.7,85)
    s.c.restore()


def window_scene(s, variant):
    """A fixed room, lens and window geometry. Only season, weather and light move."""
    configs=[
        # spring dawn, summer day, rain, autumn dusk, winter, returning blue hour
        ("spring","#a6b7aa","#f0ddbb","#d6cfb6","#40594f",False),
        ("summer","#6d9da0","#dbe0bf","#c8c8a8","#405c55",False),
        ("summer","#536f7c","#98aaa2","#7a8980","#2b4850",True),
        ("autumn","#9ba29b","#e2b080","#bfae8c","#46594f",False),
        ("winter","#9db2b3","#e0e0cd","#d1d4c3","#486061",False),
        ("winter","#2f5266","#809c9d","#7d8173","#263f49",False),
    ]
    season,sky1,sky2,wall,wood,rain=configs[variant]
    s.grad([mix(wall,PAPER,.05),mix(wall,INK,.15)])
    # Warm linen plaster and one broad shaft of natural light.
    if variant in (0,1,3,4):
        s.poly([(299,740),(1119,740),(1439,900),(38,900)],"#f0d7a6",25 if variant!=3 else 40)
        s.poly([(1125,98),(1440,0),(1440,570),(1125,734)],"#e8d1a6",27)
    s.rect(276,53,888,740,mix(wood,"#142c38",.18))
    s.rect(294,71,852,686,"#c5c0a5")
    s.c.save()
    s.c.clipRect(skia.Rect.MakeLTRB(310,87,1130,740))
    # The view is always the same bay, mountain outline and village.
    s.grad([sky1,sky2],87,740)
    if variant in (0,1,3):
        sx,sy,rr=[(933,226,35),(995,183,31),(895,365,43)][[0,1,3].index(variant)]
        s.glow(sx,sy,rr*4,"#f0d9a7",60)
        s.ellipse(sx,sy,rr,rr,"#eed9ae")
    if variant==5:
        s.glow(897,234,92,"#d5ddc5",35)
        s.ellipse(897,234,36,36,"#e3e3c9")
        for j in range(30):
            s.ellipse(s.r.uniform(343,1102),s.r.uniform(110,356),.7,.7,"#d7dec8",110)
    if variant==2:
        for xx,yy,zz in [(458,206,1.1),(913,257,1.3),(636,315,.9)]:
            s.cloud(xx,yy,zz,"#b3bcb0",100)
    else:
        s.cloud(560,228,.7,"#e3dfc8",90)
        s.cloud(1104,322,.9,"#d4d8c2",80)
    far = ["#a9b8aa","#8bab9d","#718d8d","#aaa58e","#a9bab7","#5c7e88"][variant]
    middle = ["#7c9a8c","#658d7b","#52767b","#8b967b","#859f99","#426b77"][variant]
    s.ridge([(275,522),(423,441),(570,495),(750,353),(939,490),(1080,437),(1164,496)],far,570,True,variant==4)
    s.ridge([(278,570),(459,514),(610,547),(822,500),(981,553),(1162,517)],middle,585)
    wat=["#a7bbac","#8fb3a4","#6b9395","#adab8c","#a5bcb5","#537f8a"][variant]
    s.water(555,wat,mix(wat,INK,.30),898 if variant in (0,3,5) else None)
    # Village roof geometry is held constant across every season.
    shore=["#7c9276","#5b8165","#4c6e65","#8b8f63","#bdc9bb","#3b6265"][variant]
    s.poly([(310,650),(449,618),(542,634),(635,681),(767,714),(850,740),(310,740)],shore)
    for x,y,w,h in [(376,619,51,43),(439,603,58,43),(510,636,55,42),(587,667,47,36)]:
        s.house(x,y,w,h,"#bcc0a0" if variant not in (2,5) else "#788e82",wood,variant in (2,3,5),False)
    blossom_tree(s,330,744,.88,season,True)
    s.boat(955,639,.22,variant not in (2,4,5))
    if variant==4:
        for j in range(42):
            x=s.r.uniform(318,1121); y=s.r.uniform(105,738)
            s.ellipse(x,y,s.r.uniform(1,2),s.r.uniform(1,2),"#eeeade",s.r.randint(75,185))
    if variant==0:
        for j in range(14):
            x=s.r.uniform(388,715); y=s.r.uniform(361,701)
            s.ellipse(x,y,2.2,1.1,"#e4c8ae",170)
    if variant==3:
        for j in range(12):
            x=s.r.uniform(385,740); y=s.r.uniform(458,705)
            s.poly([(x,y),(x+5,y-2),(x+3,y+5),(x-2,y+6)],"#bd8e59",200)
    if rain:
        for j in range(145):
            x=s.r.uniform(315,1127); y=s.r.uniform(92,735)
            s.line([(x,y),(x-5,y+22)],"#d1d9cb",.8,s.r.randint(20,70))
        for j in range(55):
            x=s.r.uniform(319,1125); y=s.r.uniform(102,720)
            s.ellipse(x,y,1.3,3.1,"#dbe0cf",70)
            s.line([(x+1,y+2),(x+1,y+8)],"#274d59",.6,80)
    s.c.restore()
    # Deep reveal, jambs, rails and the same worn brass latch in every frame.
    s.rect(293,70,20,687,wood)
    s.rect(1127,70,20,687,wood)
    s.rect(294,70,853,17,wood)
    s.rect(294,738,853,20,wood)
    s.rect(707,78,25,670,wood)
    s.rect(307,375,826,17,wood)
    s.line([(314,89),(314,734)],"#c7c5a5",1,130)
    s.line([(734,89),(734,736)],"#c8c6a4",1,95)
    s.line([(315,392),(1128,392)],"#b7b99d",1,100)
    s.rect(724,516,6,49,"#bba371")
    s.rect(719,533,21,7,"#c6aa71")
    s.ellipse(727,540,3,3,"#786e50")
    # Faint glass reflection, only in the upper corner, never a white template overlay.
    s.poly([(1079,93),(1126,93),(1126,318),(1034,374)],"#ebdec0",13)
    s.rect(263,756,908,27,mix(wood,"#aa9d77",.33))
    s.rect(276,783,881,12,mix(wood,INK,.15))
    s.line([(265,758),(1170,758)],"#d5c49a",1.4,120)
    # The cat and the mug occupy exactly the same places throughout the sequence.
    cat(s,898,756,.92,"#253f40" if variant<4 else "#2a4143")
    s.ellipse(541,754,45,5,"#8d8b70",80)
    s.rect(519,724,37,28,"#e2d3ae" if variant!=5 else "#b9bda6")
    s.ellipse(537.5,724,18.5,4.1,"#f0e3c0" if variant!=5 else "#d2d6ba")
    s.ellipse(538,724,15,2.5,"#7c8063")
    s.ellipse(562,737,10,9,"#ded1ad" if variant!=5 else "#b9bda6",255,3)
    s.path([("M",532,710),("C",522,698,545,689,535,674)],"#ede4cb",55,2)
    # A closed travel notebook and one leaf; the room carries memory through time.
    s.poly([(612,746),(674,742),(690,753),(626,759)],"#967b57")
    s.line([(628,756),(686,751)],"#d8c49b",2)
    s.line([(661,749),(666,735)],"#7e7e5b",1)
    s.poly([(665,737),(659,729),(671,727),(676,731)],"#a99062")
    if variant==5:
        # Last light in the same room, reflected faintly in the pane.
        s.glow(1244,666,244,"#daab65",77)
        s.poly([(1184,649),(1214,550),(1298,550),(1330,649)],"#cdb081")
        s.poly([(1192,645),(1218,554),(1253,554),(1243,645)],"#e0c591",150)
        s.line([(1256,651),(1256,791)],"#5c6355",7)
        s.ellipse(1256,795,53,7,"#575e51")
        s.glow(1085,623,85,"#dfb877",18)
    else:
        # A simple dried branch in a narrow ceramic vase, just outside the frame.
        s.path([("M",1251,792),("Q",1237,766,1246,725),("L",1276,725),
                ("Q",1287,767,1273,792),("Z",)],mix(wall,wood,.35))
        s.line([(1262,730),(1251,613),(1232,577)],wood,1.8)
        s.line([(1256,671),(1299,620)],wood,1.2)
        s.line([(1251,625),(1210,603)],wood,1.2)
        for x,y in ((1232,582),(1209,602),(1298,619),(1254,616)):
            s.ellipse(x,y,10,3.5,"#a99b72",210)
    # Narrow floor-board notes supply scale without cluttering the quiet wall.
    s.line([(0,879),(1440,852)],mix(wall,wood,.22),1,65)
    s.line([(191,900),(492,845)],mix(wall,wood,.22),1,65)
    s.line([(1262,900),(1071,858)],mix(wall,wood,.22),1,65)


SCENES=[scene01,scene02,scene03,scene04,scene05,scene06,scene07,scene08,
        scene09,scene10,scene11,scene12,scene13,scene14,scene15,scene16]


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output",type=Path,default=Path(__file__).resolve().parents[1]/"assets"/"demo")
    parser.add_argument("--only",nargs="+",type=int)
    parser.add_argument("--contact",type=Path)
    parser.add_argument("--quality",type=int,default=90)
    args=parser.parse_args()
    args.output.mkdir(parents=True,exist_ok=True)
    numbers=args.only or range(1,23)
    for number in numbers:
        if not 1<=number<=22: parser.error("scene numbers must be 1 through 22")
        scene=Scene(number)
        if number<=16: SCENES[number-1](scene)
        else: window_scene(scene,number-17)
        image=scene.finish()
        dest=args.output/f"{number:02d}.webp"
        image.save(dest,"WEBP",quality=args.quality,method=6,exact=True)
        print(f"{dest.name}  {dest.stat().st_size/1024:.1f} KiB",flush=True)
    if args.contact:
        files=[args.output/f"{n:02d}.webp" for n in range(1,23)]
        cw,ch=360,225
        sheet=Image.new("RGB",(cw*4,(ch+30)*6),"#e6e3d8")
        draw=ImageDraw.Draw(sheet)
        for j,file in enumerate(files):
            if not file.exists(): continue
            im=Image.open(file).convert("RGB"); im.thumbnail((cw,ch),Image.Resampling.LANCZOS)
            x=(j%4)*cw; y=(j//4)*(ch+30)
            sheet.paste(im,(x,y)); draw.text((x+10,y+ch+6),file.stem,fill="#304a50")
        args.contact.parent.mkdir(parents=True,exist_ok=True)
        sheet.save(args.contact,quality=92)
    total=sum(p.stat().st_size for p in args.output.glob("[0-9][0-9].webp"))
    print(f"Total: {total/1_000_000:.3f} MB",flush=True)
    if total>2_800_000: raise SystemExit("Asset budget exceeded: lower --quality")


if __name__=="__main__":
    main()
