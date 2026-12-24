import trimesh,numpy as np,sys
m=trimesh.load('car.stl'); m.merge_vertices()
v=m.vertices.copy()
c=(m.bounds[0]+m.bounds[1])/2
s=4.0/m.extents[0]
V=np.c_[-(v[:,0]-c[0])*s, (v[:,2]-m.bounds[0][2])*s, (v[:,1]-c[1])*s]   # front +x, y up, z width (proper rotation)
F=m.faces
lab=np.array(['paint']*len(F),dtype=object)
import json,os
if os.path.exists('labels.npy'): lab=np.load('labels.npy',allow_pickle=True)
scene=trimesh.Scene()
for name in sorted(set(lab)):
    idx=np.where(lab==name)[0]
    sub=trimesh.Trimesh(V,F[idx],process=False); sub.remove_unreferenced_vertices()
    scene.add_geometry(sub,node_name=name+'_n',geom_name=name)
scene.export('car.glb')
np.save('V.npy',V); np.save('F.npy',F)
print('ok',V.min(0),V.max(0))
