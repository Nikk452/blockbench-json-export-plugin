## Blockbench Json Export Plugin

Exports a **Modded Entity** with all its animations as one JSON file. A Fabric mod loads that file while the game runs, so there is no Java class for each model and no limit on how many keyframes an animation has (Java classes stop compiling at 64 KB).

## Export

1. Make the model in the **Modded Entity** format.
2. **File > Export > Export Model and Animation JSON**.
3. Save it as `assets/<your mod>/json_models/<name>.json`, and the texture wherever your renderer looks for it.

Animations are named by the last part of their name: `animation.fox.walk` is `walk`.

## Use it in a mod

Copy `JsonModels.java` into your mod and add its package line. It is written for Minecraft 1.20.1, Fabric API and Yarn names.

In the client initializer:

```java
public static final Identifier FOX = new Identifier("mymod", "fox");
public static final EntityModelLayer FOX_LAYER = JsonModels.register(FOX);
```

The renderer gets the model part with `context.getPart(FOX_LAYER)`, as with any other layer. In a `SinglePartEntityModel`:

```java
updateAnimation(entity.walkState, JsonModels.animation(FOX, "walk"), animationProgress);
```

Resource packs can replace the file, and F3+T loads it again without restarting the game.

## What it keeps

- Bones, cubes, inflation, mirrored UV and rotated cubes (each rotated cube gets a bone of its own).
- Rotation, position and scale keyframes, with linear, smooth and step. Molang numbers are worked out once, on export.
- Bezier keyframes become smooth ones, since the game has no bezier.
- Cubes and bones with export turned off are left out.

## The file

```
texture     [width, height]
parts       [name, parent or null, [pivot], [rotation in radians], cubes]
  cube      [u, v, x, y, z, width, height, depth, inflate, mirrored 0/1]
animations  name: {length, looping, bones: [{bone, target, keyframes}]}
  keyframe  [time, x, y, z, smooth 0/1]
```
