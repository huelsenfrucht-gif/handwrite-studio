import sys
from PIL import Image
fs=sys.argv[2:];W=800
ims=[Image.open(f).convert('RGB') for f in fs]
ims=[im.resize((W,int(im.height*W/im.width))) for im in ims]
H=max(i.height for i in ims);cols=3;rows=(len(ims)+cols-1)//cols
c=Image.new('RGB',(W*cols+10*(cols-1),H*rows+10*(rows-1)),'#888')
for i,im in enumerate(ims):c.paste(im,((i%cols)*(W+10),(i//cols)*(H+10)))
c.save(sys.argv[1],quality=82)
