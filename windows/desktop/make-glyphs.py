from PIL import Image,ImageFont,ImageDraw,ImageOps
from zipfile import ZipFile
from io import BytesIO
from pathlib import Path
z=ZipFile('../Cadenza/runtime/Audiveris/app/audiveris.jar')
data=[]
symbols=['p','f','mp','mf','pp','ff','ppp','fff','sfz','fp','sf']
for j,s in enumerate(symbols):
    for i,name in enumerate(['Bravura','Leland','timesbi','timesi','georgiaz']):
        music=i<2
        font=ImageFont.truetype(BytesIO(z.read('res/'+name+'.otf'))if music else 'C:/Windows/Fonts/'+name+'.ttf',80 if music else 44)
        sym=''.join(chr(0xe520+'pmfrszn'.index(c))for c in s) if music else s
        im=Image.new('L',(400,350),'white')
        ImageDraw.Draw(im).text((45,100),sym,font=font,fill=0)
        im=im.crop(ImageOps.invert(im).getbbox())
        import base64
        data.append(s+' '+str(round(im.width/im.height,3))+' '+base64.b64encode(ImageOps.invert(im).resize((24,16),Image.Resampling.BOX).tobytes()).decode())
Path('../Cadenza/runtime/readers/marks.dat').write_text(chr(10).join(data),encoding='ascii')
