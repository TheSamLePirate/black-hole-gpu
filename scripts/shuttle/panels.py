"""
The Shuttle's flight deck's two panel sheets (docs/PLAN-NAVETTE-HELICO.md, N7), drawn from data: flat colours and lines as polygons, the
legends as strings set in Jost (OFL) at their places — scripts/shuttle/panels-{fwd,aft}.json.gz —, the keys, flags, push-buttons, breakers,
knobs and placards by the code below. No picture is read: FlightGear's own sheets are retouched photographs, whose licence is not
declared, and are not used in the game (assets/shuttle/README.md).

  python scripts/shuttle/panels.py <Jost[wght].ttf> <out dir>      (Pillow) → cockpit-0.png (forward), cockpit-1.png (aft), 4096²
"""
import gzip,json,math,os,sys

from PIL import Image,ImageDraw,ImageFont
def run(side,d,im,put,K,fill_ink):
    INK=(238,238,232); DK=(16,16,18); PAN=(157,157,146)
    def T(z):  # a view's scale and origin → the atlas's px
        s,ox,oy=z; return lambda x,y:(ox+x/s,oy+y/s), s
    def rect(q,c,r=0,z=None): d.rounded_rectangle([v*K for v in q],r*K,fill=c) if r else d.rectangle([v*K for v in q],fill=c)
    def disc(x,y,r,c): d.ellipse(((x-r)*K,(y-r)*K,(x+r)*K,(y+r)*K),fill=c)
    def line(p,c,w): d.line([v*K for v in p],fill=c,width=max(1,round(w*K)))
    def text(t,cx,cy,h,c=INK,w=None):   # centred, its capitals h high
        put(t,cx-(w or len(t)*h*.78)/2,cy-h/2,w or len(t)*h*.78,h,0,c)
    def hatch(x,y,w,h):
        rect((x,y,x+w,y+h),INK); p=h*.72
        for i in range(-1,int((w+h)/p)+1):
            a=x+i*p; q=[(a,y+h),(a+p*.5,y+h),(a+p*.5+h*.75,y),(a+h*.75,y)]; q=[(min(max(u,x),x+w),v) for u,v in q]; d.polygon([(u*K,v*K) for u,v in q],fill=DK)
    def flag(t,x,y,w,h,dark=False):
        rect((x,y,x+w,y+h),(58,60,60) if dark else (205,214,206)); 
        if t: text(t,x+w/2,y+h/2,h*.56,(225,230,225) if dark else DK,w=min(w*.84,len(t)*h*.5))
    def pbutton(x,y,w,h,lines=(),face=DK,ink=INK):
        rect((x,y,x+w,y+h),(120,127,140),2.5); rect((x+1.5,y+1.5,x+w-1.5,y+h-1.5),(146,154,168),2); m=w*.12
        rect((x+m-1.5,y+m-1.5,x+w-m+1.5,y+h-m+1.5),(8,8,9),1.5); rect((x+m,y+m,x+w-m,y+h-m*1.2),face if face!=DK else (24,24,26),1)
        n=len(lines)
        for i,t in enumerate(lines): text(t,x+w/2,y+h/2+(i-(n-1)/2)*h*.16-(0 if face!=DK else h*.12),h*.1,ink,w=min(w*.6,len(t)*h*.1))
    def lamp(x,y,w,h): rect((x,y,x+w,y+h),(120,128,142),2); rect((x+1.5,y+1.5,x+w-1.5,y+h-1.5),(140,148,162),2); rect((x+w*.17,y+h*.17,x+w*.83,y+h*.8),(178,187,200),1)
    def ring(x,y,r,col): disc(x,y,r,col); disc(x,y,r*.72,(120,124,130)); disc(x,y,r*.6,(158,163,170)); line((x,y-r*.45,x,y+r*.05),(210,214,218),r*.09); line((x-r*.35,y+r*.05,x+r*.35,y+r*.05),(210,214,218),r*.09)
    def breaker(x,y,r,col,n="3"): disc(x,y,r,col); disc(x,y,r*.5,(34,33,31)); disc(x,y,r*.42,(74,70,64)); text(n,x,y,r*.42,(232,228,216),w=r*.3*len(n))
    def knob(x,y,r,mark=None):
        disc(x,y,r,(14,14,15)); disc(x,y,r*.93,(40,40,42)); disc(x,y,r*.86,(33,33,35))
        if mark: line((x,y,x+mark[0]*r,y+mark[1]*r),INK,r*.085)
    def key(x,y,w,h,lines,big=False):
        rect((x,y,x+w,y+h),(6,6,7),3); rect((x+1.6,y+1.2,x+w-1.6,y+h-2.6),(26,26,28),3); rect((x+4,y+3.4,x+w-4,y+h-6),(19,19,21),2.5); n=len(lines)
        for i,t in enumerate(lines): 
            hh=h*.3 if big else h*.17
            if t=="•": disc(x+w/2,y+h*.47,h*.06,INK)
            elif t in "+-": line((x+w*.35,y+h*.47,x+w*.65,y+h*.47),INK,h*.06); (t=="+" and line((x+w/2,y+h*.3,x+w/2,y+h*.64),INK,h*.06))
            else: text(t,x+w/2,y+h*.47+(i-(n-1)/2)*h*.24,hh,w=min(w*.72,len(t)*hh*(.72 if big else .8)))
    def square(x,y,r): rect((x-r,y-r,x+r,y+r),(18,18,18)); rect((x-r*.93,y-r*.93,x+r*.93,y+r*.93),(44,44,44),1); rect((x-r*.78,y-r*.78,x+r*.78,y+r*.78),INK,1.2); rect((x-r*.63,y-r*.63,x+r*.63,y+r*.63),(36,36,36),.6)
    if side=="fwd":
        o=(1.2,0,3560-0); X=[47,113,178,245]; Y=[133,197,260,325,390,453,517,579]; L=[("FAULT/SUMM","SYS/SUMM","MSG/RESET","ACK"),("GPC\\/CRT","A","B","C"),("I\\O/RESET","D","E","F"),("ITEM","1","2","3"),("EXEC","4","5","6"),("OPS","7","8","9"),("SPEC","-","0","+"),("RESUME","CLEAR","•","PRO")]
        rect((34,3664,264,4096),(150,149,140))
        for j,y in enumerate(Y):
            for i,x in enumerate(X):
                t=L[j][i]; ls={"GPC\\/CRT":["GPC/","CRT"],"I\\O/RESET":["I/O","RESET"]}.get(t,t.split("/") if len(t)>1 else [t]); key(x/1.2,3560+y/1.2,51.5,48,ls,len(t)==1)
        q=.96; Z=lambda *v:[c/q for c in v]
        for t,x,y,w,h,k in [("ICH",834,80,28,15,0),("PLD",834,96,28,15,1),("RAD",868,86,28,17,0),("BYP",899,86,28,17,1),("ON",868,104,28,17,0),("OP",899,104,28,17,0),("OFF",868,122,28,17,1),("CL",899,122,28,17,1),("REL",946,69,28,15,0),("LAT",946,86,28,17,0),("STO",977,86,28,17,0),("UP",934,104,41,17,0),("OP",977,104,28,17,0),("DN",934,122,41,17,0),("CL",977,122,28,17,0)]: flag(t,*Z(x,y,w,h),bool(k))
        hatch(*Z(833,113,30,16)); hatch(*Z(775,145,36,16))
        for y,n in ((408,9),(425,9),(443,4.6)):
            for i in range(int(n+.9)): hatch(*Z(813+36*i,y,min(35,36*(n-i)),15))
        for x,y,ls in ((1058,94,("ARM 1","ARM 2")),(1240,99,("DPY 1","DPY 2")),(1427,99,("JETT 1","JETT 2")),(1694,98,("ARM 1","ARM 2")),(1876,103,("DPY 1","DPY 2")),(1043,248,())): pbutton(*Z(x,y,84,86),ls)
        pbutton(*Z(1193,248,83,86),("MASTER","ALARM"),(255,84,10)); lamp(*Z(775,84,54,56))
        for i in range(2):
            for j in range(3): pbutton(*Z(1131+30*i,245+31*j,28,29)); lamp(*Z(1141+29*i,338+31*j,27,29))
        for i in range(8): square(*Z(549+28.7*i,135),13/q)
        for x,y in ((70,78),(70,222),(590,62)): X0,Y0=Z(x,y); r=(34 if x<100 else 30)/q; disc(X0,Y0,r,(24,25,28)); disc(X0,Y0,r*.95,(50,52,56)); disc(X0-r*.42,Y0+.1*r,r*.16,(8,8,8)); disc(X0+r*.42,Y0-.15*r,r*.16,(8,8,8))
        rect(Z(101,290,237,422),PAN); disc(*Z(172,356),63/q,(222,6,4)); disc(*Z(172,356),16/q,(30,30,30)); disc(*Z(170,353),9/q,(62,62,62))
        # placards
        x,y,w,h=Z(832,523,300,47); rect((x,y,x+w,y+h),DK,2); rect((x+2,y+2,x+w-2,y+h-2),(240,226,32),1)
        for i in range(26): a=x+4+i*12; line((a,y+h-3,a+10,y+3),DK,1.4)
        rect((x+w*.3,y+3,x+w*.7,y+h*.42),(240,226,32)); rect((x+w*.12,y+h*.42,x+w*.88,y+h-4),(240,226,32)); text("CAUTION",x+w/2,y+h*.25,h*.28,DK,w=w*.36); text("KEEP AREA CLEAR TO ALLOW FOR",x+w/2,y+h*.57,h*.15,DK,w=w*.72); text("COOLING AIR FLOW TO SENSORS",x+w/2,y+h*.8,h*.15,DK,w=w*.68)
        def hazard(x,y,w,h,b,lines,hh):
            rect((x,y,x+w,y+h),DK,3); p=b*1.5
            for i in range(-2,int((w+h)/p)+2,2):
                a=x+i*p; Q=[(a,y+h),(a+p,y+h),(a+p+h*.7,y),(a+h*.7,y)]; d.polygon([(min(max(u,x),x+w)*K,v*K) for u,v in Q],fill=(240,226,32))
            rect((x+b-1.5,y+b-1.5,x+w-b+1.5,y+h-b+1.5),DK); rect((x+b,y+b,x+w-b,y+h-b),(240,226,32)); n=len(lines)
            for i,t in enumerate(lines): text(t,x+w/2,y+h/2+(i-(n-1)/2)*hh*1.6,hh,DK,w=min((w-2*b)*.92,len(t)*hh*.78))
        hazard(*Z(1264,424,306,90),23,("WARNING","USE CAUTION WHEN HANDLING","WINDOW SHADES AND SHIELDS","TEMPERATURES MAY EXCEED 120"),8.4)
        hazard(*Z(1391,536,217,122),20,("WARNING:","THIS SURFACE IS AN EXPOSED AREA OF THE CREW","MODULE PRESSURE VESSEL. EQUIPMENT IMPACT","OR CONCENTRATED LOAD COULD CAUSE FAILURE","OF THIS THIN (0.045 in.) PRESSURE VESSEL SKIN"),7.6)
        x,y,w,h=Z(888,606,140,88); rect((x-1,y-1,x+w+1,y+h+1),INK); rect((x,y,x+w,y+h),(26,42,132)); text("Warning",x+w/2,y+h*.2,h*.17,w=w*.56)
        for i,t in enumerate(("Docking Mechanism Control","panel contains connectors with","cadmium oxide corrosion products")): text(t,x+w/2,y+h*(.44+i*.1),h*.062,w=w*(.74,.8,.86)[i])
        text("DO NOT DISTURB",x+w/2,y+h*.86,h*.115,w=w*.82); x,y,w,h=Z(882,581,147,18); rect((x,y,x+w,y+h),(36,150,96)); text("PRYBAR HERE",x+w/2,y+h/2,h*.42,w=w*.54)
        x,y,w,h=Z(827,460,203,50); rect((x,y,x+w,y+h),PAN); text("Canada",x+w/2,y+h*.5,h*.72,(30,30,32),w=w*.95)
        for x0,n in ((1149,"1"),(1186,"2")):
            x,y,w,h=Z(x0,463,31,107); rect((x,y,x+w,y+h),(171,160,146))
            for i,t in enumerate("MON "+n): t!=" " and text(t,x+w/2,y+h*(.2+.19*i)-(i==4)*3,11,(214,208,198))
        x,y,w,h=Z(1065,595,242,58); rect((x,y,x+w,y+h),(147,139,126))
        for i,t in enumerate("4567123"): rect((x+w*(.065+.1435*i)-5,y+h*.55,x+w*(.065+.1435*i)+5,y+h*.75),(128,120,108)); text(t,x+w*(.065+.1435*i),y+h*.65,6,DK)
        for P,txt in (((525,716,255,145),(("APDS CONTROL COMMANDS",642,730,145),("OPEN",598,772,27),("HOOKS",596,785,34),("OPEN",698,772,27),("LATCHES",697,785,48),("UNDOCKING",695,832,59))),((803,712,260,148),(("PYRO COMMANDS",931,721,94),("PYRO CIRC",877,742,57),("PROT OFF",876,756,53),("PYRO CIRC",977,741,58),("PROT ON",976,755,46),("ACT HOOKS",873,824,59),("FIRING",879,836,36),("PAS HOOKS",975,824,60),("FIRING",981,836,36)))):
            x,y,w,h=Z(*P); rect((x-20,y-3,x+w+2,y+h+3),PAN); c=14; d.polygon([(u*K,v*K) for u,v in ((x+c,y),(x+w,y),(x+w,y+h),(x+c,y+h),(x,y+h-c),(x,y+c))],fill=(207,214,198))
            disc(x+6,y+h*.46,19,(120,110,90)); disc(x+4,y+h*.44,17,(206,198,176)); disc(x+2,y+h*.42,12,(222,216,198))
            for t,a,b,ww in txt: a,b,ww=Z(a,b,ww); text(t,a,b,9.5,DK,w=ww)
        g=lambda x,y,w,h:(1080+x/1.3,2620+(y-650)/1.3,w/1.3,h/1.3)
        for x,y in ((41,773),(185,740),(322,776)): lamp(*g(x,y,87,75))
        for x,t in ((72,"ARM"),(275,"DN")): pbutton(*g(x,893,114,117)); a,b,w,h=g(x,893,114,117); text(t,a+w/2,b+h*.35,h*.19,w=w*(.42 if t=="ARM" else .26))
        o=lambda x,y:(2860+x/1.6,3280+y/1.6); fx=0
        for t,x,y,w,h,k in [("OP",124,52,48,26,0),("CL",178,52,48,26,0),("REL",243,84,50,26,0),("LAT",243,114,50,26,0),("STO",243,144,50,26,0),("DPY",243,175,50,26,0),("RDY",243,205,50,26,0),("ENTER",229,236,65,29,1),("",243,269,50,27,0)]: flag(t,*o(x,y),w/1.6,h/1.6,bool(k))
        hatch(*o(232,52),60/1.6,26/1.6); hatch(*o(295,52),52/1.6,26/1.6)
        rect((*o(255,92),*o(350,715)),PAN); rect((*o(214,725),*o(408,1305)),PAN); flag("REL",*o(243,84),50/1.6,26/1.6)
        for t,y in (("LAT",114),("STO",144),("DPY",175),("RDY",205),("",269)): flag(t,*o(243,y),50/1.6,26/1.6)
        flag("ENTER",*o(229,236),65/1.6,29/1.6,True); R=19/1.6; RD=(170,24,32)
        for i in range(13): ring(*o(327,115+48*i),R,RD)
        for i in range(7): ring(*o(279,403+48*i),R,RD)
        ring(*o(282,746),R,RD); ring(*o(282,794),R,RD)
        for i in range(12): ring(*o(333,746+48*i),R,RD); ring(*o(384,746+48*i),R,RD)
        for y in (852,897): disc(*o(285,y),24/1.6,(222,6,4)); disc(*o(285,y),7/1.6,(30,30,30))
        for y in (806,849): a,b=o(236,y); disc(a,b,11.5,(60,60,62)); disc(a,b,9.5,(40,40,42)); line((a-6,b-3,a+6,b+3),(8,8,8),2.2); line((a-3,b+6,a+3,b-6),(8,8,8),2.2)
        for i in range(9):
            breaker(*o(238,896+48*i),22/1.6,(22,20,20))
            if i: breaker(*o(285,896+48*i),22/1.6,(22,20,20))
        for y in (116,277):
            a,b=o(1267,y); w,h=318/1.6,149/1.6; rect((a,b,a+w,b+h),(196,196,186),4); rect((a+1,b+1,a+w-1,b+h-1),(34,34,32),4)
            for i,t in enumerate(("CONT. NO. MC434-0068-","LT ASSY, INTR, DC PWR","CONTR: NAS-9-17800","NSN:","ILC TECHNOLOGY, INC.","S/N 31573-        MFR P/N","US                DATE:")): put(t,a+5,b+7+i*12.2,len(t)*5.6,6.6,0,(196,196,186))
            for x0,y0,w0 in ((127,6,66),(32,43,160),(62,68,46),(158,68,33),(119,80,73)): rect((a+x0,b+y0,a+x0+w0,b+y0+9),(152,154,142))
        kn=(o,1.6,0)
        rect((*o(1250,455),*o(1730,695)),PAN); rect((*o(1590,240),*o(1643,430)),PAN); pbutton(*o(1597,238),46/1.6,46/1.6)
        for y in (307,341,375,406): disc(*o(1610,y),14/1.6,(112,104,94)); disc(*o(1610,y),12/1.6,(168,158,146)); a,b=o(1610,y); line((a,b,a+6,b-3),INK,1)
    else:
        o=lambda x,y:(2860+x/1.6,3500+y/1.6)
        rect((*o(-14,24),*o(300,262)),PAN)
        for t,x,y,w in [("REL",47,24,50),("OP",100,24,50),("CL",153,24,50),("LAT",47,55,50),("STO",47,85,50),("DPY",47,115,50),("RDY",47,146,50),("",50,176,50),("RUN",50,206,50),("HALT",50,237,50)]: flag(t,*o(x,y),w/1.6,28/1.6)
        hatch(*o(207,24),50/1.6,28/1.6); hatch(*o(262,24),60/1.6,28/1.6); rect((*o(60,300),*o(462,953)),PAN); YE=(240,226,32); RE=(222,6,4); R=23.5/1.6
        for i in range(6): breaker(*o(91,326+46.4*i),R,YE)
        for i in range(8): breaker(*o(91,605+46.4*i),R,RE)
        for i in range(12): breaker(*o(141,419+46.4*i),R,RE); breaker(*o(190,419+46.4*i),R,RE); ring(*o(333,394+48*i),19/1.6,(170,24,32)); ring(*o(384,394+48*i),19/1.6,(170,24,32))
        for i in range(9):
            breaker(*o(238,546+48*i),22/1.6,(22,20,20)); breaker(*o(285,546+48*i),22/1.6,(22,20,20))
        for y in (836,883,930): breaker(*o(435,y),R,YE)
        rect((*o(910,765),*o(1160,953)),PAN)
        for i,r in enumerate((790,836,883,930)):
            for x,n in ((1034,"10"),(1084,"7.5"),(1134,"7.5")): breaker(*o(x,r),R,YE,n)
        breaker(*o(985,836),R,YE,"5"); breaker(*o(985,883),R,YE,"7.5"); breaker(*o(935,930),R,YE,"5"); breaker(*o(985,930),R,RE)
        # the GPC status lamps' matrix
        for j in range(5):
            key(1160+5/2,2780+(568+80*j-540+0)/1.5+440-440,40,48,[str(j+1)],True) if False else None
    s=0 if side=="fwd" else -352
    if side=="aft": o=lambda x,y:(2860+x/1.6,3500+y/1.6)
    knob(*o(1374,570+s),106/1.6); knob(*o(1620,570+s),108/1.6,(-.86,.28)); rect((*o(1784,752+s),*o(1898,1262+s)),PAN); rect((*o(1898,752+s),*o(1957,938+s)),PAN)
    for i,y in enumerate((782,846,911,974,1038,1103,1166,1230)):
        knob(*o(1812,y+s),27/1.6); knob(*o(1870,y+s),27/1.6,(-.86,.28)); i<3 and knob(*o(1927,y+s),27/1.6,(-.86,.28) if i==2 else None)
    for i in range(5):
        for j in range(11): square(*o(1566+48*i,774+48*j+s),24/1.6)
        if side=="fwd": square(*o(851+48*i,673),24/1.6)
    square(*o(1116,809+s),58/1.6)
    if side=="fwd": square(*o(851,625),24/1.6); knob(*o(907,619),27/1.6); knob(*o(964,619),27/1.6,(-.86,.28))


def sheet(J, F, side):
    K=2; N=4096*K
    pal={k:tuple(v) for k,v in J["palette"].items()}; im=Image.new("RGB",(N,N),pal["panel"]); d=ImageDraw.Draw(im)
    def area(p): x=p[::2];y=p[1::2]; return 0.5*sum(x[i-1]*y[i]-x[i]*y[i-1] for i in range(len(x)))
    def fill(dr,ps,mode,col):
        # (the holes left open: each colour on its own mask, its rings by size)
        M=Image.new("1",(N,N)); md=ImageDraw.Draw(M)
        A=[(area(p),p) for p in ps]; big=max(A,key=lambda t:abs(t[0]))[0]; s=1 if big>0 else -1
        for a,p in sorted(A,key=lambda t:-abs(t[0])): md.polygon([(p[i]*K/4,p[i+1]*K/4) for i in range(0,len(p),2)],fill=1 if a*s>0 else 0)
        im.paste(col,mask=M)
    order=sorted(J["flat"],key=lambda k:-max([abs(area(p)) for p in J["flat"][k]] or [0]))
    for k in order:
        if J["flat"][k]: fill(d,J["flat"][k],0,pal[k])
    INK=(238,238,232); fill(d,J["ink"],0,INK); fill(d,J["white"],0,INK); fill(d,J["dark"],0,(20,20,22))
    fonts={}
    def font(px,wt):
        k=(px,wt)
        if k not in fonts: f=ImageFont.truetype(F,px); f.set_variation_by_axes([wt]); fonts[k]=f
        return fonts[k]
    SS=2
    def put(t,x,y,w,h,inv,col=None,ang=0):
        if inv==1:
            d.rounded_rectangle((x*K,y*K,(x+w)*K,(y+h)*K),2.5*K,fill=INK); x,y,w,h=x+w*.1,y+h*.2,w*.8,h*.6
        # its capitals as high as the engraved ones, its letters spaced to its width
        par="(" in t or ")" in t; px=max(int(round(h*K*SS/(0.70 if not par else 0.95))),6); f=font(px,620); sub=str.maketrans("","")
        adv=[f.getlength(c) if c not in "▼▲" else px*.6 for c in t]; nat=sum(adv); W=w*K*SS; sp=(W-nat)/max(len(t)-1,1) if len(t)>1 else 0; sq=1.0
        if sp<-0.06*px: sq=W/max(nat-0.06*px*(len(t)-1),1); sp=-0.06*px*sq
        if sp>0.5*px: sp=0.5*px
        L=Image.new("L",(int(W/min(sq,1))+2*px,2*px)); l=ImageDraw.Draw(L); X=px/2; base=1.4*px; sps=sp/sq
        for c,a in zip(t,adv):
            if c in "▼▲":
                s=px*.52; q=[(X+px*.04,base-s),(X+px*.04+s,base-s),(X+px*.04+s/2,base)] if c=="▼" else [(X+px*.04,base),(X+px*.04+s,base),(X+px*.04+s/2,base-s)]; l.polygon(q,fill=255)
            else: l.text((X,base),c,font=f,fill=255,anchor="ls")
            X+=a+sps
        if sq!=1: L=L.resize((max(1,int(L.width*sq)),L.height),Image.BICUBIC)
        L=L.resize((max(1,L.width//SS),max(1,L.height//SS)),Image.BOX); ox=x*K-px/2*sq/SS; oy=(y+h)*K-base/SS
        if par: oy=(y+h)*K-1.28*px/SS
        if len(t)==1: ox=x*K+(w*K-adv[0]/SS)/2-px/2/SS
        if inv==2:   # (engraved askew: x, y its middle)
            P=Image.new("L",(300,300)); P.paste(L,(round(150-px/2*sq/SS-w*K/2),round(150+h*K/2-base/SS))); P=P.rotate(ang,Image.BICUBIC); im.paste(INK,(round(x*K)-150,round(y*K)-150),P); return
        im.paste((40,40,40) if inv==1 else (col or INK),(int(round(ox)),int(round(oy))),L)
    for t,x,y,w,h,k,*a in J["text"]: put(t,x,y,w,h,k,None,*a)
    if side=="fwd":   # the glareshield's askew keys: the commander's, then the pilot's
        def tile(cx,cy,r,ang,lines,frame):
            q=lambda R:[(cx*K+R*K*(u*math.cos(ang)-v*math.sin(ang)),cy*K+R*K*(u*math.sin(ang)+v*math.cos(ang))) for u,v in ((-1,-1),(1,-1),(1,1),(-1,1))]
            d.polygon(q(r*1.7),fill=pal["panel"])
            if frame: d.polygon(q(r*1.33),fill=(120,127,140)); d.polygon(q(r*1.27),fill=(146,154,168)); d.polygon(q(r*1.06),fill=(8,8,9))
            d.polygon(q(r),fill=(24,24,26)); d.polygon(q(r*.93),fill=(14,14,16))
            for t,v,h in lines: put(t,cx-v*r*math.sin(ang),cy+v*r*math.cos(ang),len(t)*h*.72,h,2,None,-math.degrees(ang))
        A,C=("AUTO",-.36,7.4),("CSS",-.36,7.4); AM=[("AUTO",-.42,6.2),("MAN",.2,6.2)]; B=[("BFC",0,6.4)]
        for cx,cy,l,f in ((891,2448.5,[C],0),(954,2413,[A],0),(923,2503.5,[C],0),(985,2472,[A],0),(778.5,2571,AM,1),(706.5,2614,AM,1),(634,2651.5,B,1)): tile(cx,cy,21.5,math.radians(-28),l,f)
        for cx,cy,l,f in ((3000,2848.5,[A],0),(3058.5,2878.5,[C],0),(2972.5,2904.5,[A],0),(3031.5,2934.5,[C],0),(3190,2944.5,AM,1),(3258.5,2979.5,AM,1),(3332,3014.5,B,1)): tile(cx,cy,21.5,math.radians(27),l,f)
    run(side,d,im,put,K,INK)
    return im.resize((4096,4096),Image.BOX)


if __name__ == "__main__":
    font, out = sys.argv[1:3]; here = os.path.dirname(os.path.abspath(__file__)); os.makedirs(out, exist_ok=True)
    for k, side in enumerate(("fwd", "aft")):
        J = json.loads(gzip.open(f"{here}/panels-{side}.json.gz").read())
        sheet(J, font, side).save(f"{out}/cockpit-{k}.png")
