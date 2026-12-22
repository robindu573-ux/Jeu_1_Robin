"""Petite boîte à outils bmesh : primitives, UV en projection cubique, AO Cycles, export glb."""
import math
import os

import bpy  # doit précéder bmesh / mathutils
import bmesh
from mathutils import Euler, Matrix, Vector, noise

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "public", "assets")

# taille d'une tuile de texture en mètres, par matériau
TILE = {"rust": 2.4, "gunmetal": 1.0, "tread": 1.0, "wood": 1.6, "concrete": 4.0, "rock": 4.0,
        "temple": 4.0, "rubber": .35, "glove": .3, "skin": 1.6, "coral": 1.0, "paint": 3.0}


# matières dont les arêtes laissent voir le métal
WORN = ("gun_dark", "gun_white", "gun_orange", "gun_yellow", "gun_navy", "gun_teal")


def fillet(pts, r, n=3):
    """Arrondit les coins d'un polygone 2D ; r : rayon commun, ou un par point."""
    out = []
    for i, p in enumerate(pts):
        a, b, c = Vector(pts[i - 1]), Vector(p), Vector(pts[(i + 1) % len(pts)])
        q = r[i] if isinstance(r, (list, tuple)) else r
        d, e = a - b, c - b
        q = min(q, d.length * .45, e.length * .45)
        if q < 1e-5:
            out.append(tuple(b))
            continue
        s, t = b + d.normalized() * q, b + e.normalized() * q
        out += [tuple((1 - k) ** 2 * s + 2 * k * (1 - k) * b + k * k * t) for k in [j / n for j in range(n + 1)]]
    return out


def mat(name):
    return bpy.data.materials.get(name) or bpy.data.materials.new(name)


class Part:
    """Accumule des primitives ; build() produit un objet fini avec UV et AO."""

    def __init__(self, name, uv=1.0, uv_swap=()):
        self.name, self.uv, self.uv_swap = name, uv, uv_swap
        self.bm = bmesh.new()
        self.mats = []
        self.xf = Matrix.Identity(4)

    # -- interne --
    def _slot(self, material):
        if material not in self.mats:
            self.mats.append(material)
        return self.mats.index(material)

    def _add(self, bm, material, m=None, worn=()):
        """worn : faces de chanfrein, mises à nu sur les pièces d'arme peintes."""
        i = self._slot(material)
        for f in bm.faces:
            f.material_index = i
        if material in WORN and worn:
            j = self._slot("gun_edge")
            for f in worn:
                if f.is_valid:
                    f.material_index = j
        bm.transform(self.xf @ (m or Matrix.Identity(4)))
        me = bpy.data.meshes.new("t")
        bm.to_mesh(me)
        bm.free()
        self.bm.from_mesh(me)
        bpy.data.meshes.remove(me)
        return self

    # -- primitives --
    def box(self, c, s, material, bevel=.015, rot=(0, 0, 0), div=None):
        bm = bmesh.new()
        worn = ()
        bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.scale(bm, vec=s, verts=bm.verts)
        if div:
            for ax in range(3):
                for k in range(1, int(s[ax] / div)):
                    co = [0, 0, 0]
                    no = [0, 0, 0]
                    co[ax] = -s[ax] / 2 + s[ax] * k / int(s[ax] / div)
                    no[ax] = 1
                    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
        elif bevel:
            b = min(bevel, min(s) * .45)
            worn = bmesh.ops.bevel(bm, geom=bm.edges[:], offset=b, segments=2 if bevel > .03 else 1, affect="EDGES", profile=.6)["faces"]
        return self._add(bm, material, Matrix.Translation(c) @ Euler([math.radians(a) for a in rot]).to_matrix().to_4x4(), worn)

    def prof(self, pts, w, material, x=0.0, bevel=.0016, w2=None):
        """Plaque découpée : contour (y, z) extrudé en largeur, arêtes chanfreinées. w2 : largeur en haut."""
        bm = bmesh.new()
        zs = [p[1] for p in pts]
        lo, hi = min(zs), max(zs)
        half = lambda z: (w if w2 is None else w + (w2 - w) * (z - lo) / (hi - lo)) / 2
        a = [bm.verts.new((x - half(z), y, z)) for y, z in pts]
        b = [bm.verts.new((x + half(z), y, z)) for y, z in pts]
        bm.faces.new(a)
        bm.faces.new(b[::-1])
        for i in range(len(pts)):
            j = (i + 1) % len(pts)
            bm.faces.new((a[j], a[i], b[i], b[j]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        worn = ()
        if bevel:
            e = [e for e in bm.edges if e.calc_face_angle(0) > .45]
            worn = bmesh.ops.bevel(bm, geom=e, offset=bevel, segments=1, affect="EDGES", profile=.5, clamp_overlap=True)["faces"]
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
        return self._add(bm, material, None, worn)

    def cyl(self, a, b, r, material, r2=None, seg=16, bevel=0.0):
        a, b = Vector(a), Vector(b)
        bm = bmesh.new()
        worn = ()
        L = (b - a).length
        bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=L)
        if bevel:
            e = [e for e in bm.edges if len(e.link_faces) == 2 and any(len(f.verts) > 4 for f in e.link_faces)]
            worn = bmesh.ops.bevel(bm, geom=e, offset=bevel, segments=2, affect="EDGES", profile=.5)["faces"]
        q = Vector((0, 0, 1)).rotation_difference((b - a).normalized()).to_matrix().to_4x4()
        return self._add(bm, material, Matrix.Translation((a + b) / 2) @ q, worn)

    def ring(self, c, axis, R, r, material, seg=24, sides=8):
        bm = bmesh.new()
        rows = []
        for i in range(seg):
            t = i / seg * math.tau
            rows.append([bm.verts.new(((R + r * math.cos(u)) * math.cos(t), (R + r * math.cos(u)) * math.sin(t), r * math.sin(u)))
                         for u in [j / sides * math.tau for j in range(sides)]])
        for i in range(seg):
            for j in range(sides):
                bm.faces.new((rows[i][j], rows[(i + 1) % seg][j], rows[(i + 1) % seg][(j + 1) % sides], rows[i][(j + 1) % sides]))
        q = Vector((0, 0, 1)).rotation_difference(Vector(axis).normalized()).to_matrix().to_4x4()
        return self._add(bm, material, Matrix.Translation(c) @ q)

    def tube(self, pts, r, material, seg=8, r_end=None):
        pts = [Vector(p) for p in pts]
        bm = bmesh.new()
        rows = []
        up = Vector((0.13, 0.21, .97)).normalized()
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            s = d.cross(up)
            s = (s if s.length > .05 else d.cross(Vector((1, 0, 0)))).normalized()
            n = s.cross(d).normalized()
            rr = r if r_end is None else r + (r_end - r) * i / (len(pts) - 1)
            rows.append([bm.verts.new(p + (s * math.cos(a) + n * math.sin(a)) * rr) for a in [k / seg * math.tau for k in range(seg)]])
        for a, b in zip(rows, rows[1:]):
            for k in range(seg):
                bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
        bm.faces.new(rows[0][::-1])
        bm.faces.new(rows[-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return self._add(bm, material)

    def ball(self, c, r, material, seg=16, rot=(0, 0, 0)):
        r = (r, r, r) if isinstance(r, (int, float)) else r
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(6, seg * 2 // 3), radius=1)
        m = Matrix.Translation(c) @ Euler([math.radians(a) for a in rot]).to_matrix().to_4x4() @ Matrix.Diagonal((*r, 1))
        return self._add(bm, material, m)

    def rock(self, c, r, material, seed=0, amp=.35, sub=4, freq=1.1):
        r = (r, r, r) if isinstance(r, (int, float)) else r
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1)
        for v in bm.verts:
            p = v.co * freq + Vector((seed * 7.3, seed * 3.1, seed))
            v.co *= 1 + amp * (noise.noise(p) + .5 * noise.noise(p * 2.3) + .25 * abs(noise.noise(p * 5)) - .3 * noise.voronoi(p * 1.4)[0][0])
        return self._add(bm, material, Matrix.Translation(c) @ Matrix.Diagonal((*r, 1)))

    def loft(self, rows, material, close=False, caps=False, double=False):
        """rows : liste de sections (listes de points de même longueur)."""
        bm = bmesh.new()
        vs = [[bm.verts.new(p) for p in r] for r in rows]
        n = len(rows[0])
        for a, b in zip(vs, vs[1:]):
            for k in range(n if close else n - 1):
                q = []
                for v in (a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]):
                    if all((v.co - w.co).length > 1e-5 for w in q):
                        q.append(v)
                if len(q) > 2:
                    bm.faces.new(q)
        if caps:
            bm.faces.new(vs[0][::-1])
            bm.faces.new(vs[-1])
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if double:
            bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=double)
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return self._add(bm, material)

    def rivets(self, a, b, n, material, r=.022, axis=(0, -1, 0)):
        a, b, ax = Vector(a), Vector(b), Vector(axis)
        for i in range(n):
            p = a.lerp(b, i / max(1, n - 1))
            self.cyl(p, p + ax * r * .6, r, material, r2=r * .6, seg=6)
        return self

    def cut(self, co, no):
        g = self.bm.verts[:] + self.bm.edges[:] + self.bm.faces[:]
        bmesh.ops.bisect_plane(self.bm, geom=g, plane_co=co, plane_no=no, clear_outer=True)
        return self

    # -- finalisation --
    def build(self, remesh=None, decimate=None, angle=38, ao=.8, dummies=(), noise_amp=0, noise_freq=6):
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        for m in self.mats:
            me.materials.append(mat(m))
        bpy.context.view_layer.objects.active = ob
        ob.select_set(True)
        if remesh:
            def mod(kind, **kw):
                m = ob.modifiers.new("m", kind)
                for k, v in kw.items():
                    setattr(m, k, v)
                bpy.ops.object.modifier_apply(modifier=m.name)
            mod("REMESH", mode="VOXEL", voxel_size=remesh)
            mod("SMOOTH", factor=.6, iterations=5)
            me = ob.data
            if noise_amp:
                for v in me.vertices:
                    v.co += v.normal * noise_amp * noise.noise(v.co * noise_freq)
            if decimate:
                mod("DECIMATE", ratio=decimate)
            me = ob.data
            for p in me.polygons:
                p.material_index = 0
        # UV cubique
        uv = me.uv_layers.new(name="UVMap").data
        for p in me.polygons:
            n = p.normal
            name = me.materials[p.material_index].name
            s = self.uv / next((v for k, v in TILE.items() if name.startswith(k)), 1)
            ax = max(range(3), key=lambda i: abs(n[i]))
            for li in p.loop_indices:
                c = me.vertices[me.loops[li].vertex_index].co
                u, v = ((c.y, c.z), (c.x, c.z), (c.x, c.y))[ax]
                if ax == 2 and name in self.uv_swap:
                    u, v = v, u
                uv[li].uv = (u * s, v * s)
        for p in me.polygons:
            p.use_smooth = True
        me.set_sharp_from_angle(angle=math.radians(angle))
        # AO -> vertex color
        ca = me.color_attributes.new("Color", "BYTE_COLOR", "CORNER")
        me.color_attributes.active_color = ca
        me.color_attributes.render_color_index = 0
        if ao:
            extra = []
            for c, s in dummies:
                bpy.ops.mesh.primitive_cube_add(size=1, location=c, scale=s)
                extra.append(bpy.context.active_object)
            sc = bpy.context.scene
            sc.world.light_settings.distance = ao
            bpy.ops.object.select_all(action="DESELECT")
            ob.select_set(True)
            bpy.context.view_layer.objects.active = ob
            bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
            for e in extra:
                bpy.data.objects.remove(e)
            # un sommet enfoui dans une autre pièce ressort noir et assombrit toute sa face : on prend ses voisins visibles
            for p in me.polygons:
                v = [ca.data[li].color[0] for li in p.loop_indices]
                ok = [x for x in v if x > .03]
                if len(ok) < len(v):
                    fill = sum(ok) / len(ok) * .85 if ok else .62
                    for li, x in zip(p.loop_indices, v):
                        if x <= .03:
                            ca.data[li].color = (fill, fill, fill, 1)
        else:
            for d in ca.data:
                d.color = (1, 1, 1, 1)
        ob.hide_render = True
        ob.select_set(False)
        print(f"  {self.name}: {len(me.polygons)} faces", flush=True)
        return ob


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.world = bpy.data.worlds.new("w")
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 24
    sc.render.bake.margin = 0


def export(name):
    for o in bpy.context.scene.objects:
        o.hide_render = False
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, name + ".glb"), export_format="GLB", export_yup=True,
                              export_apply=True, export_normals=True, export_texcoords=True,
                              export_vertex_color="ACTIVE", export_all_vertex_colors=False,
                              export_animations=False, export_materials="EXPORT")
