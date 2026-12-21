"""Print-scale drawing passes, deterministic across film frames and bounded in memory."""
import numpy as np
from PIL import Image, ImageFilter

STYLES = {"pencil", "hybrid", "color", "watercolor"}


def illustrate(image, style, stroke=60, split=50):
    if style not in STYLES or (style=="hybrid" and split<=0):
        return image
    w,h=image.size
    scale=max(.7,max(w,h)/1792)
    result=Image.new("RGB",image.size)
    x=np.arange(w,dtype=np.float32)[None,:]
    # Absolute paper coordinates keep the hatch phase independent of strip boundaries.
    for top in range(0,h,192):
        end=min(top+192,h)
        pad=round(14*scale)
        y0,y1=max(0,top-pad),min(h,end+pad)
        part=image.crop((0,y0,w,y1))
        y=np.arange(top,end,dtype=np.float32)[:,None]
        rng=np.random.default_rng(5017+top)
        noise=rng.standard_normal((end-top,w),dtype=np.float32)
        fibre=np.sin(.092*x+.83*np.sin(.023*y))+.8*np.sin(.19*y+.017*x)
        paper=247+noise*2.35+fibre*.95
        # Slight hand tremor and pigment pooling along boundaries.
        wave=np.sin(.027*x/scale+.73*np.cos(.064*y/scale))
        ripple=np.sin(.043*y/scale+np.sin(.12*x/scale))
        wet=style=="watercolor"
        amount=scale*(2.45 if wet else .46)
        u=np.clip(np.rint(x+amount*(ripple+.21*noise)),0,w-1).astype(np.int32)
        v=np.clip(np.rint(y-y0+amount*(wave+.18*noise)),0,y1-y0-1).astype(np.int32)
        gray=part.convert("L")
        light=np.asarray(gray.filter(ImageFilter.GaussianBlur(.82*scale)),dtype=np.float32)
        tone=np.asarray(gray.filter(ImageFilter.GaussianBlur(3.1*scale)),dtype=np.float32)[v,u]
        edge=np.zeros_like(light)
        for d,weight in [(max(1,round(.7*scale)),1.0),(max(1,round(2*scale)),.41)]:
            dx=np.abs(light[:,2*d:]-light[:,:-2*d])
            dy=np.abs(light[2*d:]-light[:-2*d])
            edge[:,d:-d]=np.maximum(edge[:,d:-d],dx*weight)
            edge[d:-d,:]=np.maximum(edge[d:-d,:],dy*weight)
        # Keep the dark side of a crease more pronounced than the lit edge.
        ink=np.maximum(0,edge[v,u]-6)*1.6+np.maximum(0,tone-light[v,u]-5)*1.26
        ink=np.minimum(ink,184)*(.42+stroke*.011)*np.clip(.85+.13*noise+.08*wave,.36,1.08)
        shade=np.clip((186-tone)/160,0,1)
        if wet:
            washes=np.asarray(part.filter(ImageFilter.GaussianBlur(2.45*scale)),dtype=np.float32)[v,u]
            pigment=np.floor((washes+fibre[:,:,None]*3)/13)*13+6
            wash=(.48*washes+.52*pigment)
            strength=np.clip(.68+.075*fibre+.08*wave+.069*shade,.44,.91)
            paint=paper[:,:,None]*(1-strength[:,:,None])+wash*strength[:,:,None]
            paint-=(ink*.25)[:,:,None]
        else:
            t=scale*1.58
            hatch=np.maximum(0,np.cos((x*.76+y+.42*wave)/t)-.63)*66*shade
            hatch+=np.maximum(0,np.cos((x-y*.69+.74*ripple)/(t*.74))-.71)*74*shade**2
            graphite=paper-ink-46*shade**1.4-hatch
            paint=graphite[:,:,None]*np.array([1.012,1.005,.982],dtype=np.float32)
            if style=="color":
                colour=np.asarray(part.filter(ImageFilter.GaussianBlur(1.34*scale)),dtype=np.float32)[v,u]
                paint=paint*.60+colour*.40-ink[:,:,None]*.26
            if style=="hybrid" and split<100:
                width=max(1,w*.052)
                mix=np.clip(.5+(x-w*split/100+wave*4*scale)/width,0,1)[:,:,None]
                paint=paint*(1-mix)+np.asarray(part)[top-y0:end-y0]*mix
        result.paste(Image.fromarray(np.clip(paint,0,255).astype(np.uint8)),(0,top))
    return result
