"""Build Cabin's lake arrival in Blender. Render review frames separately."""

import json
import math
import random
from pathlib import Path

import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector, noise


ROOT = Path(__file__).resolve().parents[2]
PROD = ROOT.parent / "Cinematic Production"
ASSETS = PROD / "assets"
SOURCE = ROOT / "assets/nordic/walkthrough.blend"
OUTPUT = PROD / "Lake arrival.blend"
rng = random.Random(829)

with bpy.data.libraries.load(str(SOURCE)) as (available, imported):
    imported.scenes = ["Cabin walkthrough"]
source = imported.scenes[0]
scene = bpy.data.scenes.new("Lake arrival")
if scene.name != "Lake arrival":
    bpy.data.scenes.remove(scene)
    bpy.data.scenes.remove(source)
    raise RuntimeError("Build in a fresh Blender session or remove the previous Lake arrival scene first")
bpy.context.window.scene = scene


def collection(name):
    group = bpy.data.collections.new(name)
    scene.collection.children.link(group)
    return group


architecture = collection("01 Cabin and boardwalk")
geography = collection("02 Lake and terrain")
planting = collection("03 Shore planting")
lighting = collection("04 Light and air")
cinematography = collection("05 Camera")


def material(name, color=(.5, .5, .5), roughness=.5):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = next(node for node in mat.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    return mat, mat.node_tree, shader


def box(name, center, size, mat, group=architecture, bevel=0):
    x, y, z = (side / 2 for side in size)
    vertices = [(-x,-y,-z),(x,-y,-z),(x,y,-z),(-x,y,-z),(-x,-y,z),(x,-y,z),(x,y,z),(-x,y,z)]
    faces = [(3,2,1,0),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7),(4,5,6,7)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    obj = bpy.data.objects.new(name, mesh)
    group.objects.link(obj)
    obj.location = center
    obj.data.materials.append(mat)
    if bevel:
        edge = obj.modifiers.new("Light on edges", "BEVEL")
        edge.width = bevel
        edge.segments = 2
    return obj


def grid(name, x, y, z, mat, group=geography):
    points = np.column_stack((x.ravel(), y.ravel(), z.ravel()))
    indices = np.arange(z.size, dtype=np.int32).reshape(z.shape)
    faces = np.column_stack(tuple(part.ravel() for part in (
        indices[:-1, :-1], indices[:-1, 1:], indices[1:, 1:], indices[1:, :-1]
    )))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points.tolist(), [], faces.tolist(), shade_flat=False)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    group.objects.link(obj)
    mesh.materials.append(mat)
    return obj


def socket(tree, kind, output, **inputs):
    node = tree.nodes.new(kind)
    for name, value in inputs.items():
        if isinstance(value, bpy.types.NodeSocket):
            tree.links.new(value, node.inputs[name])
        else:
            node.inputs[name].default_value = value
    return node.outputs[output]


def math_node(tree, operator, a, b=0):
    node = tree.nodes.new("ShaderNodeMath")
    node.operation = operator
    for index, value in enumerate((a, b)):
        if isinstance(value, bpy.types.NodeSocket):
            tree.links.new(value, node.inputs[index])
        else:
            node.inputs[index].default_value = value
    return node.outputs[0]


def noise_fac(tree, coordinates, scale, detail=4, roughness=.65):
    return socket(tree, "ShaderNodeTexNoise", "Fac", Vector=coordinates, Scale=scale,
                  Detail=detail, Roughness=roughness)


def color_ramp(tree, factor, stops):
    node = tree.nodes.new("ShaderNodeValToRGB")
    tree.links.new(factor, node.inputs[0])
    for index, (position, color) in enumerate(stops):
        entry = node.color_ramp.elements[index] if index < 2 else node.color_ramp.elements.new(position)
        entry.position = position
        entry.color = (*color, 1)
    return node.outputs[0]


def mapped(tree, coordinates, scale):
    node = tree.nodes.new("ShaderNodeVectorMath")
    node.operation = "MULTIPLY"
    tree.links.new(coordinates, node.inputs[0])
    node.inputs[1].default_value = scale
    return node.outputs[0]


def bump(tree, shader, height, strength, distance):
    normal = socket(tree, "ShaderNodeBump", "Normal", Height=height, Strength=strength, Distance=distance)
    tree.links.new(normal, shader.inputs["Normal"])


def timber(name, low, high, axis):
    mat, tree, shader = material(name, roughness=.65)
    coord = tree.nodes.new("ShaderNodeTexCoord").outputs["Object"]
    grain = noise_fac(tree, mapped(tree, coord, axis), 1, 3)
    colors = color_ramp(tree, grain, [(.19, low), (.79, high)])
    tree.links.new(colors, shader.inputs["Base Color"])
    bump(tree, shader, grain, .28, .010)
    return mat


def texture(path, tree, coord, non_color=False):
    node = tree.nodes.new("ShaderNodeTexImage")
    node.image = bpy.data.images.load(str(path), check_existing=True)
    if non_color:
        node.image.colorspace_settings.name = "Non-Color"
    tree.links.new(coord, node.inputs["Vector"])
    return node.outputs["Color"]


def scanned_surface(key, name, scale, tone):
    mat, tree, shader = material(name, roughness=.84)
    coords = mapped(tree, tree.nodes.new("ShaderNodeTexCoord").outputs["Object"], scale)
    directory = ASSETS / key / "textures"
    colors = texture(directory / f"{key}_diff_1k.jpg", tree, coords)
    multiply = tree.nodes.new("ShaderNodeMixRGB")
    multiply.blend_type = "MULTIPLY"
    multiply.inputs[0].default_value = 1
    multiply.inputs[2].default_value = (*tone, 1)
    tree.links.new(colors, multiply.inputs[1])
    tree.links.new(multiply.outputs[0], shader.inputs["Base Color"])
    bump(tree, shader, colors, .3, .025)
    return mat


cladding = timber("Exterior | oiled larch", (.025,.029,.022), (.107,.078,.051), (31, 32, 1.2))
oak = timber("Interior | whitewashed oak", (.31,.194,.101), (.61,.44,.27), (2.2, 39, 25))
endgrain = timber("Weathered timber trim", (.080,.064,.045), (.23,.160,.093), (2, 32, 28))
deck = scanned_surface("wood_planks_dirt", "Deck | weathered plank scan", (.44,.44,.44), (.59,.54,.46))
ground = scanned_surface("forest_ground_04", "Shore | forest floor scan", (.27,.27,.27), (.67,.72,.63))
roof = material("Roof | matte seam steel", (.028,.036,.038), .47)[0]
stone = material("Foundation | wet granite", (.12,.137,.132), .82)[0]
lime = material("Interior | chalk limewash", (.52,.48,.37), .83)[0]
glass, _, glass_shader = material("Glazing | clear", (.96,.97,.98), .055)
glass_shader.inputs["Transmission Weight"].default_value = 1
glass_shader.inputs["Specular IOR Level"].default_value = .31
glass_shader.inputs["IOR"].default_value = 1.46

exclude = ("Fjord", "Quiet island", "Nordic spruce", "Pine trunk", "Scandinavian ridge", "Icosphere",
           "Left wall", "Right wall", "Front wall", "Porch stone plinth",
           "Porch deck", "Porch rim beam", "Walkway", "Folded roof", "Woven rug", "Picture frame",
           "Mountain print", "Interior Printed sentence", "Interior Manuscript page",
           "Interior Ceramic mug", "Interior Mug handle", "Interior Coffee", "Interior Research book")
keep = [obj for obj in source.objects if obj.type in {"MESH", "EMPTY"} and not obj.name.startswith(exclude)]
for obj in keep:
    architecture.objects.link(obj)
    if not obj.parent:
        obj.location.x += 3.8
    if obj.type == "EMPTY":
        continue
    name = obj.name
    if name.startswith(("DoorLeft pane", "DoorRight pane")):
        obj.data.materials[0] = glass
    elif name.startswith(("Gable", "Door lintel")):
        obj.data.materials[0] = cladding
    elif name.startswith(("Cabin floor", "Interior Oak desktop")):
        obj.data.materials[0] = oak
    elif name.startswith(("Door", "Chimney")):
        obj.data.materials[0] = roof
    elif name.startswith("Stone foundation"):
        obj.data.materials[0] = stone
    elif name.startswith("Back wall"):
        obj.data.materials[0] = lime

cx = 6.8
desk_location = Vector((6.06,.49,0))
desk_rotation = Matrix.Rotation(math.pi/2, 3, "Z")
desk_origin = Vector((cx,.8,0))


def on_desk(x, y, z):
    return desk_location + desk_rotation @ (Vector((x,y,z)) - desk_origin)


for obj in keep:
    if not obj.name.startswith("Interior "):
        continue
    old_location = obj.location.copy()
    if any(part in obj.name for part in ("Lamp", "lamp")):
        old_location.x -= .67
    obj.location = on_desk(*old_location)
    obj.rotation_euler.rotate_axis("Z", math.pi/2)
    if any(part in obj.name for part in ("Lamp foot", "lamp bulb", "desk lamp")):
        for face in obj.data.polygons:
            face.use_smooth = True
        obj.modifiers.new("Even highlights", "WEIGHTED_NORMAL")

paper = material("Manuscript | uncoated ivory", (.79,.72,.59), .90)[0]
ink = material("Manuscript | graphite ink", (.065,.069,.058), .84)[0]
for index in range(4):
    sheet = box("Loose manuscript leaf", on_desk(6.62-index*.008,.62,1.603+index*.0015),
                (.62,.43,.0013), paper, bevel=.0004)
    sheet.rotation_euler.z = math.pi/2 + .015*index

font = bpy.data.curves.new("Manuscript lettering", "FONT")
font.body = (
    "The Far Shore\n\n"
    "Morning came across the water. The boards were still wet.\n"
    "From the window I could see the far bank beginning to show,\n"
    "first the dark tops of the trees and then a small break between\n"
    "them where a path led out of sight. I put the kettle on and\n"
    "left the door open while I waited.\n\n"
    "By then the room had enough light to write in."
)
font.size = .0131
font.space_line = 1.46
font.materials.append(ink)
manuscript = bpy.data.objects.new("The Far Shore | manuscript ink", font)
architecture.objects.link(manuscript)
manuscript.location = on_desk(6.336,.79,1.609)
manuscript.rotation_euler.z = math.pi/2
manuscript.visible_shadow = False

for index, color in enumerate(((.077,.106,.068), (.17,.094,.059), (.25,.25,.20))):
    x, y, base = 6.13 + .015*index, 1.07, 1.599 + .051*index
    book_angle = math.pi/2 + (.09, -.055, .11)[index]
    cover = material(f"Notebook {index + 1} | woven cover", color, .84)[0]
    for lift, shell, mat in ((.005, (.35,.25,.009), cover), (.026,(.339,.239,.031), paper),
                             (.047,(.35,.25,.009),cover)):
        book = box("Clothbound notebook", on_desk(x,y,base+lift), shell, mat, bevel=.004)
        book.rotation_euler.z = book_angle

ceramic, ceramic_tree, ceramic_shader = material("Cup | hand-thrown oatmeal glaze", (.37,.32,.24), .32)
ceramic_coordinates = ceramic_tree.nodes.new("ShaderNodeTexCoord").outputs["Object"]
speckle = noise_fac(ceramic_tree, ceramic_coordinates, 132, 2)
glaze = color_ramp(ceramic_tree, speckle, [(.23,(.22,.18,.13)),(.70,(.55,.48,.35))])
ceramic_tree.links.new(glaze, ceramic_shader.inputs["Base Color"])
bump(ceramic_tree, ceramic_shader, speckle, .14, .0012)
cup_center = on_desk(7.19,.58,1.600)
angles = np.linspace(0,math.tau,81)
profile = np.array(((.0001,.006),(.046,.006),(.053,.009),(.056,.018),(.061,.032),(.064,.065),
                    (.066,.106),(.065,.113),(.062,.116),(.058,.113),(.057,.104),
                    (.055,.065),(.053,.036),(.047,.022),(.0001,.021)))
radius, angle = np.meshgrid(profile[:,0],angles)
height = np.repeat(profile[:,1][None,:], len(angles),axis=0)
cup = grid("Turned ceramic cup", radius*np.cos(angle), radius*np.sin(angle), height, ceramic, architecture)
cup.location = cup_center
handle_data = bpy.data.curves.new("Ceramic handle profile", "CURVE")
handle_data.dimensions = "3D"
handle_data.resolution_u = 24
handle_data.bevel_depth = .009
handle_data.bevel_resolution = 6
handle_data.materials.append(ceramic)
handle_spline = handle_data.splines.new("BEZIER")
handle_spline.bezier_points.add(3)
for point, coordinate in zip(handle_spline.bezier_points,
                             ((.060,0,.093),(.097,0,.092),(.099,0,.054),(.054,0,.031))):
    point.co = coordinate
    point.handle_left_type = point.handle_right_type = "AUTO"
handle = bpy.data.objects.new("Ceramic cup handle", handle_data)
architecture.objects.link(handle)
handle.location = cup_center
handle.rotation_euler.z = .87
coffee = material("Coffee | dark surface", (.028,.014,.008), .26)[0]
disk_radius, disk_angle = np.meshgrid((.0001,.056),angles)
drink = grid("Coffee surface", disk_radius*np.cos(disk_angle), disk_radius*np.sin(disk_angle),
             np.zeros_like(disk_radius), coffee, architecture)
drink.location = cup_center + Vector((0,0,.089))

chair_path = ASSETS / "painted_wooden_chair_02/painted_wooden_chair_02_1k.gltf"
bpy.ops.import_scene.gltf(filepath=str(chair_path))
chair_parts = list(bpy.context.selected_objects)
chair = bpy.data.objects.new("Painted chair | writing desk", None)
architecture.objects.link(chair)
for part in chair_parts:
    for group in list(part.users_collection):
        group.objects.unlink(part)
    architecture.objects.link(part)
    if part.parent is None:
        part.parent = chair
chair.location = (6.86,.50,.74)
chair.rotation_euler.z = math.radians(-75)

for side in (-1, 1):
    x = cx + side * 1.66
    box("Cabin side sill", (x, 0, .98), (.17, 3.82, .50), lime, bevel=.012)
    box("Cabin side header", (x, 0, 2.68), (.17, 3.82, .47), lime, bevel=.012)
    for y in (-1.47, 1.51):
        box("Solid side pier", (x, y, 1.84), (.17, .89, 1.27), lime)
    box("Side window", (x, .02, 1.86), (.022, 2.18, 1.27), glass)
    for y in (-1.045, -.35, .37, 1.085):
        box("Side frame mullion", (x, y, 1.85), (.23, .045, 1.34), roof, bevel=.008)
    for z in (1.23, 2.49):
        box("Side window reveal", (x, .018, z), (.22, 2.16, .08), endgrain, bevel=.008)

    for i in range(31):
        y = -1.83 + i * .121
        length = 2.11 if abs(y) >= 1.10 else .57
        for z in ([1.80] if length > 1 else [1.01, 2.62]):
            board = box("Side larch board", (cx + side * 1.763, y, z),
                        (.054, .116, length), cladding, bevel=.003)
            board.location.x += rng.uniform(-.004, .004)

    slab = box("Standing seam roof", (cx + side * .96, 0, 3.65),
               (2.83, 4.48, .115), roof, bevel=.015)
    slab.rotation_euler.y = side * math.radians(44)
    for i in range(10):
        y = -2.14 + i * .475
        seam = box("Raised roof seam", (cx + side * .997, y, 3.711),
                   (2.82, .021, .032), roof, bevel=.004)
        seam.rotation_euler.y = slab.rotation_euler.y
    fascia = box("Larch fascia", (cx + side * .96, -2.29, 3.64),
                 (2.81, .10, .15), endgrain, bevel=.008)
    fascia.rotation_euler.y = slab.rotation_euler.y

    for i in range(7):
        x = cx + side * (.96 + i * .114)
        box("Front larch board", (x, -1.96, 1.78), (.108,.14,2.15), cladding, bevel=.004)
    for i in range(14):
        x = cx + side * (i+.45) * .123
        top = 4.46 - abs(x-cx) * .96
        box("Gable larch board", (x, -1.929, (top+2.83)/2),
            (.117,.049,top-2.83), cladding, bevel=.004)
    for y in (-2.69, -3.31, -5.04, -6.53, -8.02):
        span = 1.69 if y > -3.33 else .65
        box("Pier piling", (cx+side*span,y,.10), (.19,.20,1.04), endgrain, bevel=.014)
    box("Boardwalk stringer", (cx+side*.67,-5.79,.47), (.13,5.20,.16), endgrain, bevel=.009)
    box("Porch ledger", (cx+side*1.84,-2.65,.50), (.16,1.52,.20), endgrain, bevel=.008)

for i in range(39):
    y = -2.01 - .162*i
    width = 4.0 if y > -3.52 else 1.61
    box("Boardwalk plank", (cx+rng.uniform(-.014,.014), y, .614),
        (width, .156, .061+rng.random()*.003), deck, bevel=.005)
for x in (cx-.79, cx+.79):
    box("Mooring post", (x,-8.16,.68), (.095,.093,1.48), endgrain, bevel=.013)

rug = material("Wool | moss and oat", (.22,.21,.145), .97)[0]
box("Wool floor runner", (cx,-.70,.752), (1.54,1.58,.019), rug, bevel=.008)
for i in range(22):
    x = cx - .73 + .069*i
    box("Runner fringe", (x,-1.505,.7515), (.021,.076,.008), rug, bevel=.002)


def shore(x, y):
    n = noise.fractal(Vector((x*.22, y*.22, 5.83)), 1.08, 2.11, 4)
    main = 5.1 * math.exp(-((x-13)/15)**2 - ((y-10)/12.3)**2)
    right = 14 * math.exp(-((x-55)/41)**2 - ((y-34)/30)**2)
    far = 20 * math.exp(-((x-136)/85)**2 - ((y-87)/55)**2)
    left = 4.9 * math.exp(-((x+42)/16)**2 - ((y+14)/31)**2)
    limit = min(1, math.hypot(x-cx, y) / 7)
    height = main + right + far + left - 3.4 + n * .58
    return .12 * (1-limit) + height * limit


x, y = np.meshgrid(np.linspace(-96,245,450), np.linspace(-90,170,345))
z = np.fromiter((shore(a,b) for a,b in zip(x.ravel(), y.ravel())), dtype=float).reshape(x.shape)
grid("Sculpted shore | cabin and treeline", x, y, z, ground)


def terrain_material():
    mat, tree, shader = material("Valley | heather, granite and old snow", roughness=.93)
    geometry = tree.nodes.new("ShaderNodeNewGeometry")
    coords = geometry.outputs["Position"]
    zs = socket(tree, "ShaderNodeSeparateXYZ", "Z", Vector=coords)
    slope = socket(tree, "ShaderNodeSeparateXYZ", "Z", Vector=geometry.outputs["Normal"])
    broad = noise_fac(tree, coords, .006, 5)
    fine = noise_fac(tree, mapped(tree, coords, (1,.83,.19)), .11, 5)
    altitude = math_node(tree, "ADD", zs, math_node(tree, "MULTIPLY", broad, 260))
    snowline = math_node(tree, "ADD", 1100, math_node(tree, "MULTIPLY", slope, -270))
    snow = math_node(tree, "MULTIPLY", math_node(tree, "SUBTRACT", altitude, snowline), .012)
    snow = math_node(tree, "MINIMUM", 1, math_node(tree, "MAXIMUM", 0, snow))
    foliage = color_ramp(tree, broad, [(.2,(.024,.044,.032)),(.79,(.098,.133,.086))])
    granite = color_ramp(tree, fine, [(.19,(.074,.084,.089)),(.85,(.25,.252,.233))])
    forestline = math_node(tree, "MULTIPLY", math_node(tree, "SUBTRACT", altitude, 505), .0046)
    mix = tree.nodes.new("ShaderNodeMixRGB")
    tree.links.new(forestline, mix.inputs[0])
    tree.links.new(foliage, mix.inputs[1])
    tree.links.new(granite, mix.inputs[2])
    snowmix = tree.nodes.new("ShaderNodeMixRGB")
    tree.links.new(snow, snowmix.inputs[0])
    tree.links.new(mix.outputs[0], snowmix.inputs[1])
    snowmix.inputs[2].default_value = (.78,.84,.88,1)
    tree.links.new(snowmix.outputs[0], shader.inputs["Base Color"])
    bump(tree, shader, fine, .32, 2.4)
    return mat


def terrain():
    tilepaths = sorted((ASSETS / "elevation").glob("*.png"))
    indices = [(tuple(map(int, path.stem.split("-"))), path) for path in tilepaths]
    xmin = min(x for (x,y), _ in indices)
    ymin = min(y for (x,y), _ in indices)
    heights = np.empty((768,768), dtype=np.float32)
    for (tile_x, tile_y), path in indices:
        img = bpy.data.images.load(str(path))
        img.colorspace_settings.name = "Non-Color"
        data = np.empty(256*256*4, dtype=np.float32)
        img.pixels.foreach_get(data)
        values = np.rint(data.reshape(256,256,4)[::-1,:,:3] * 255)
        tile = values[:,:,0]*256 + values[:,:,1] + values[:,:,2]/256 - 32768
        a, b = (tile_x-xmin)*256, (tile_y-ymin)*256
        heights[b:b+256,a:a+256] = tile
        bpy.data.images.remove(img)

    latitude, longitude = 61.815, 6.961
    scale = math.cos(math.radians(latitude)) * 40075016.686 / (4096 * 256)
    origin_x = (longitude+180)/360*4096*256 - xmin*256
    origin_y = (1-math.asinh(math.tan(math.radians(latitude)))/math.pi)/2*4096*256 - ymin*256
    east, north = np.meshgrid((np.arange(768)+.5-origin_x)*scale,
                              (origin_y-(np.arange(768)+.5))*scale)
    heading = math.radians(145)
    local_x = .94*(east*math.cos(heading)-north*math.sin(heading))
    local_y = .94*(east*math.sin(heading)+north*math.cos(heading))
    radius = np.hypot(local_x, local_y)
    taper = np.clip((radius-150)/420,0,1)
    elevation = np.minimum((heights-52.35)*.91, 0) + np.maximum((heights-52.35)*.91, 0)*taper
    elevation -= 8*(1-taper)
    grid("Lodalen | Kartverket DTM", local_x[::-1], local_y[::-1], elevation[::-1], terrain_material())
    print("DEM altitude range:", float(heights.min()), float(heights.max()), flush=True)


terrain()

water, tree, shader = material("Lake | wind ripples and deep reflections", (.021,.060,.053), .078)
shader.inputs["IOR"].default_value = 1.333
shader.inputs["Transmission Weight"].default_value = .82
coords = tree.nodes.new("ShaderNodeTexCoord").outputs["Object"]
surface = tree.nodes.new("ShaderNodeTexNoise")
surface.noise_dimensions = "4D"
tree.links.new(mapped(tree, coords, (.46,1.24,1)), surface.inputs["Vector"])
surface.inputs["Scale"].default_value = 4.9
surface.inputs["Detail"].default_value = 3
surface.inputs["W"].default_value = .40
surface.inputs["W"].keyframe_insert("default_value", frame=1)
surface.inputs["W"].default_value = .80
surface.inputs["W"].keyframe_insert("default_value", frame=360)
bump(tree, shader, surface.outputs["Fac"], .165, .043)
roughness = color_ramp(tree, noise_fac(tree, coords,.08,2),
                       [(.18,(.027,.027,.027)),(.84,(.103,.103,.103))])
tree.links.new(roughness, shader.inputs["Roughness"])
grid("Lake surface", *np.meshgrid([-7000,7000],[-7000,7000]), np.zeros((2,2)), water)
lakebed = material("Lakebed", (.012,.032,.031), .94)[0]
box("Lakebed", (0,0,-13),(14000,14000,.3), lakebed, geography)


def asset_set(key, names=None):
    filename = ASSETS / key / (key+"_1k.blend")
    with bpy.data.libraries.load(str(filename)) as (available, loaded):
        loaded.objects = [name for name in available.objects if names is None or name in names]
    return [obj for obj in loaded.objects if obj.type == "MESH"]


def instance(model, name, x, y, z, scale, stretch=1):
    obj = model.copy()
    obj.name = name
    obj.parent = None
    planting.objects.link(obj)
    obj.location = (x,y,z)
    obj.rotation_euler.z = rng.uniform(0, math.tau)
    obj.scale = (scale,scale,scale*stretch)
    return obj


fir_names = {"fir_sapling_medium_"+variant+"_LOD2" for variant in "abc"}
firs = asset_set("fir_sapling_medium", fir_names)
ferns = asset_set("fern_02")
grass_names = {"grass_medium_01_small_"+variant+"_LOD1" for variant in "ab"}
grasses = asset_set("grass_medium_01", grass_names)
bpy.ops.import_scene.gltf(filepath=str(ASSETS / "rock_moss_set_01/rock_moss_set_01_1k.gltf"))
rocks = [obj for obj in bpy.context.selected_objects if obj.type == "MESH"]
for obj in rocks:
    for group in list(obj.users_collection):
        group.objects.unlink(obj)

bpy.context.view_layer.update()
for label, models in (("fir",firs),("rock",rocks),("fern",ferns),("grass",grasses)):
    if not models:
        raise RuntimeError(f"No models available for {label}")
    print(label, [(obj.name,tuple(round(v,2) for v in obj.dimensions),len(obj.data.polygons)) for obj in models], flush=True)


def height_of(obj):
    return max(vertex[2] for vertex in obj.bound_box) - min(vertex[2] for vertex in obj.bound_box)


for i in range(680):
    x = rng.uniform(-47, 151) if i < 450 else rng.uniform(-26,40)
    y = rng.uniform(-26,105) if i < 450 else rng.uniform(-7,33)
    z = shore(x,y)
    if z < .37 or (-2 < y < 3.2 and -1 < x < 10.1) or (x<11 and x>1 and y<1):
        continue
    if y < 2.5 and 2 < x < 14:
        continue
    ref = rng.choice(firs)
    h = rng.uniform(2.9,10.5)
    instance(ref,"Fir | shore canopy", x,y,z-.15, h / max(.6, height_of(ref)), rng.uniform(.93,1.26))

for x,y,h in [(2.75,4.7,9.6),(10.6,2.2,8.7),(12.2,-.10,7.5),(-1,5,12.5),(8.3,7.8,9.1),(14.1,-1,5.0)]:
    ref = rng.choice(firs)
    instance(ref,"Fir | cabin framing", x,y,shore(x,y)-.14,h / max(.6,height_of(ref)))

for i in range(1500):
    x, y = rng.uniform(-23,52), rng.uniform(-18,28)
    z = shore(x,y)
    if z < -.22 or (4.5 < x < 9.1 and -8.5 < y < 2.5):
        continue
    if i < 360:
        ref = rng.choice(rocks)
        size = rng.uniform(.32,1.4) if z < .8 else rng.uniform(.22, .88)
        instance(ref, "Shore boulder | moss and granite", x,y,z-.086,size, rng.uniform(.70,1.04))
    else:
        choices = ferns if i % 5 == 0 else grasses
        ref = rng.choice(choices)
        scale = rng.uniform(.6,1.65) if choices is ferns else rng.uniform(1.16,2.49)
        instance(ref, "Shore undergrowth", x,y,z-.027,scale)

for x,y,s in [(5.4,-2.8,1.4),(8.2,-3.47,1.32),(4.44,-2.38,1.2),(9.2,-2.8,1.7),
              (7.85,-5.8,1.9),(5.37,-5.1,1.4),(5.0,-6.15,.87),(8.2,-7.1,.74)]:
    instance(rng.choice(rocks), "Granite | pier and waterline", x,y, max(-.14,shore(x,y))-.19,s*.68)


world = bpy.data.worlds.new("Kloppenheim | dawn skylight")
scene.world = world
world.use_nodes = True
tree = world.node_tree
environment = tree.nodes.new("ShaderNodeTexEnvironment")
environment.image = bpy.data.images.load(str(ASSETS/"kloppenheim_01_puresky/kloppenheim_01_puresky_4k.hdr"))
background = next(node for node in tree.nodes if node.type == "BACKGROUND")
tree.links.new(environment.outputs["Color"], background.inputs["Color"])
background.inputs["Strength"].default_value = .83


def area_light(name, position, target, power, size, color):
    data = bpy.data.lights.new(name, "AREA")
    data.energy, data.shape, data.size, data.color = power, "DISK", size, color
    obj = bpy.data.objects.new(name,data)
    lighting.objects.link(obj)
    obj.location = position
    obj.rotation_euler = (Vector(target)-obj.location).to_track_quat("-Z","Y").to_euler()
    obj.visible_camera = False
    obj.visible_glossy = False
    obj.visible_transmission = False
    data.specular_factor = 0
    data.transmission_factor = 0


sun = bpy.data.lights.new("Low warm sun through cloud", "SUN")
sun.angle, sun.energy, sun.color = math.radians(17), 1.30, (1,.90,.77)
sun_obj = bpy.data.objects.new(sun.name,sun)
lighting.objects.link(sun_obj)
sun_obj.rotation_euler = Vector((.38,.74,-.78)).to_track_quat("-Z","Y").to_euler()
area_light("Warm desk lamp", on_desk(6.98,1.15,2.068),on_desk(7.06,.67,1.60), 29, .12,(1,.79,.54))
area_light("Warm indirect ceiling bounce", (6.76,1.23,2.62),(6.80,-1.9,1.43), 13, .87,(1,.84,.67))
area_light("Cool window bounce", (5.69,.06,2.65),(6.49,.76,1.67), 18, .55,(.76,.88,1))

mist = bpy.data.materials.new("Valley air | atmospheric perspective")
mist.use_nodes = True
mist_tree = mist.node_tree
mist_tree.nodes.clear()
volume = mist_tree.nodes.new("ShaderNodeVolumeScatter")
volume.inputs["Color"].default_value = (.71,.85,.94,1)
volume.inputs["Density"].default_value = .00017
volume.inputs["Anisotropy"].default_value = .21
output = mist_tree.nodes.new("ShaderNodeOutputMaterial")
mist_tree.links.new(volume.outputs[0],output.inputs["Volume"])
box("Valley atmosphere", (0,900,525),(8500,9300,1250),mist,lighting)

low_mist = bpy.data.materials.new("Lake mist | low irregular pockets")
low_mist.use_nodes = True
tree = low_mist.node_tree
tree.nodes.clear()
geom = tree.nodes.new("ShaderNodeNewGeometry")
pos = geom.outputs["Position"]
height = socket(tree, "ShaderNodeSeparateXYZ", "Z", Vector=pos)
falloff = math_node(tree, "MAXIMUM", 0, math_node(tree, "SUBTRACT", 1, math_node(tree,"MULTIPLY",height,.26)))
pockets = noise_fac(tree, mapped(tree,pos,(.028,.042,.16)), .95, 2)
density = math_node(tree, "MULTIPLY", falloff, math_node(tree, "MULTIPLY", .008, pockets))
vol = tree.nodes.new("ShaderNodeVolumeScatter")
vol.inputs["Color"].default_value = (.79,.87,.91,1)
vol.inputs["Anisotropy"].default_value = .18
tree.links.new(density, vol.inputs["Density"])
out = tree.nodes.new("ShaderNodeOutputMaterial")
tree.links.new(vol.outputs[0],out.inputs["Volume"])
box("Low mist over distant inlet", (-22,155,2.3),(235,290,4.9),low_mist,lighting)

camera_data = bpy.data.cameras.new("Arrival | 28 mm")
camera = bpy.data.objects.new("Arrival camera", camera_data)
cinematography.objects.link(camera)
scene.camera = camera
camera_data.lens = 28
camera_data.clip_start = .03
camera_data.clip_end = 14000
camera.rotation_mode = "QUATERNION"
route = [
    (1, (-5.1,-32.4,2.07), (2.2,1.5,5.85)),
    (100, (-2.65,-23.35,1.73), (4.51,1.2,4.30)),
    (194, (1.40,-13.55,1.83), (6.0,-.7,2.19)),
    (248, (5.32,-8.23,1.91), (6.81,-1.1,1.81)),
    (285, (6.74,-5.08,2.13), (6.84,.12,1.76)),
    (315, (6.80,-2.65,2.13), (6.84,.77,1.53)),
    (337, (6.95,-1.44,2.14), (6.24,.58,1.76)),
    (360, (7.42,-1.16,2.21), (5.98,.48,1.88)),
]
for frame, position, target in route:
    camera.location = position
    camera.rotation_quaternion = (Vector(target)-camera.location).to_track_quat("-Z","Y")
    camera.keyframe_insert(data_path="location",frame=frame, group="Dolly")
    camera.keyframe_insert(data_path="rotation_quaternion",frame=frame, group="Dolly")

for name, sign in (("DoorLeft",-1),("DoorRight",1)):
    door = next(obj for obj in keep if obj.name.startswith(name) and obj.type == "EMPTY")
    x = door.location.x
    for frame, delta in ((1,0),(257,0),(304,.87),(360,.87)):
        door.location.x = x + sign * delta
        door.keyframe_insert(data_path="location",frame=frame, group="Door slide")

for name, frame in (("Across the lake",1),("Shore and cabin",194),("Crossing the threshold",325),("At the writing desk",360)):
    scene.timeline_markers.new(name, frame=frame)

scene.frame_start, scene.frame_end = 1, 360
scene.frame_set(1)
scene.render.fps = 30
scene.render.resolution_x, scene.render.resolution_y = 1920,1080
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_depth = "8"
scene.render.engine = "CYCLES"
scene.cycles.device = "GPU"
scene.cycles.samples = 64
scene.cycles.adaptive_threshold = .02
scene.cycles.use_adaptive_sampling = True
scene.cycles.use_denoising = True
scene.cycles.denoiser = "OPTIX"
scene.cycles.max_bounces = 8
scene.cycles.diffuse_bounces = 3
scene.cycles.glossy_bounces = 4
scene.cycles.transmission_bounces = 5
scene.cycles.transparent_max_bounces = 8
scene.cycles.volume_bounces = 1
scene.render.use_motion_blur = False
scene.view_settings.view_transform = "AgX"
scene.view_settings.exposure = .44
scene.view_settings.look = "AgX - Medium High Contrast"
scene.render.filepath = str(PROD/"stills"/"arrival-")
scene["sequence"] = "Lake arrival"
scene["review_frames"] = "1, 194, 360"
bpy.data.scenes.remove(source)
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT), copy=True)

anchors = {
    "threshold": Vector((cx, -1.99, 1.72)),
    "desk": on_desk(6.62,.62,1.607),
    "pier": Vector((cx,-7.95,.65)),
}
anchor_frames = []
for frame in range(scene.frame_start, scene.frame_end + 1):
    scene.frame_set(frame)
    projections = {}
    for name, point in anchors.items():
        x, y, depth = world_to_camera_view(scene, camera, point)
        projections[name] = [round(x, 5), round(1-y, 5), round(depth, 5)]
    anchor_frames.append({"frame": frame, "anchors": projections})
scene.frame_set(1)
(PROD / "lake-anchors.json").write_text(json.dumps({
    "fps": scene.render.fps,
    "resolution": [scene.render.resolution_x, scene.render.resolution_y],
    "coordinates": "Normalized top-left x and y followed by camera depth in meters. Coverage and occlusion are separate.",
    "worldPoints": {name: list(point) for name, point in anchors.items()},
    "frames": anchor_frames,
}, indent=2), encoding="utf-8")
print("Saved", OUTPUT, "| active scene:", scene.name, "| Objects:", len(scene.objects), flush=True)
