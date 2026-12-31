import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.fabricmc.fabric.api.client.rendering.v1.EntityModelLayerRegistry;
import net.minecraft.client.MinecraftClient;
import net.minecraft.client.model.Dilation;
import net.minecraft.client.model.ModelData;
import net.minecraft.client.model.ModelPartBuilder;
import net.minecraft.client.model.ModelPartData;
import net.minecraft.client.model.ModelTransform;
import net.minecraft.client.model.TexturedModelData;
import net.minecraft.client.render.entity.animation.Animation;
import net.minecraft.client.render.entity.animation.AnimationHelper;
import net.minecraft.client.render.entity.animation.Keyframe;
import net.minecraft.client.render.entity.animation.Transformation;
import net.minecraft.client.render.entity.model.EntityModelLayer;
import net.minecraft.util.Identifier;
import org.joml.Vector3f;

import java.io.IOException;
import java.io.Reader;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Models and animations of the Blockbench plugin "Model and Animation JSON", read from
 * assets/<namespace>/json_models/<path>.json. Resource packs can replace them, and F3+T reads them again.
 * Minecraft 1.20.1, Fabric, Yarn names. Client only.
 */
public final class JsonModels {
    private static final Animation EMPTY = Animation.Builder.create(1f).looping().build();
    private static final Map<Identifier, Map<String, Animation>> ANIMATIONS = new ConcurrentHashMap<>();

    private JsonModels() {
    }

    /** Registers the model's layer; call it once from the client initializer. */
    public static EntityModelLayer register(Identifier id) {
        EntityModelLayer layer = new EntityModelLayer(id, "main");
        EntityModelLayerRegistry.registerModelLayer(layer, () -> load(id));
        return layer;
    }

    /** An animation of a registered model. Ask for it each time it plays, so that a reload shows; an empty one if there is none by that name. */
    public static Animation animation(Identifier id, String name) {
        return ANIMATIONS.getOrDefault(id, Map.of()).getOrDefault(name, EMPTY);
    }

    private static TexturedModelData load(Identifier id) {
        Identifier file = new Identifier(id.getNamespace(), "json_models/" + id.getPath() + ".json");
        try (Reader in = MinecraftClient.getInstance().getResourceManager().openAsReader(file)) {
            JsonObject root = JsonParser.parseReader(in).getAsJsonObject();
            ANIMATIONS.put(id, animations(root.getAsJsonObject("animations")));
            return model(root);
        } catch (IOException e) {
            throw new IllegalStateException("Could not read the model " + file, e);
        }
    }

    public static TexturedModelData model(JsonObject root) {
        ModelData data = new ModelData();
        Map<String, ModelPartData> parts = new HashMap<>();
        for (JsonElement element : root.getAsJsonArray("parts")) {
            JsonArray part = element.getAsJsonArray();
            JsonArray pivot = part.get(2).getAsJsonArray(), rotation = part.get(3).getAsJsonArray();
            ModelPartBuilder cubes = ModelPartBuilder.create();
            for (JsonElement cube : part.get(4).getAsJsonArray()) {
                JsonArray c = cube.getAsJsonArray();
                cubes.uv(c.get(0).getAsInt(), c.get(1).getAsInt()).mirrored(c.get(9).getAsInt() == 1)
                        .cuboid(number(c, 2), number(c, 3), number(c, 4), number(c, 5), number(c, 6), number(c, 7), new Dilation(number(c, 8)));
            }
            ModelPartData parent = part.get(1).isJsonNull() ? data.getRoot() : parts.get(part.get(1).getAsString());
            String name = part.get(0).getAsString();
            parts.put(name, parent.addChild(name, cubes, ModelTransform.of(number(pivot, 0), number(pivot, 1), number(pivot, 2),
                    number(rotation, 0), number(rotation, 1), number(rotation, 2))));
        }
        JsonArray texture = root.getAsJsonArray("texture");
        return TexturedModelData.of(data, texture.get(0).getAsInt(), texture.get(1).getAsInt());
    }

    public static Map<String, Animation> animations(JsonObject root) {
        Map<String, Animation> out = new HashMap<>();
        for (Map.Entry<String, JsonElement> entry : root.entrySet()) {
            JsonObject animation = entry.getValue().getAsJsonObject();
            Animation.Builder builder = Animation.Builder.create(animation.get("length").getAsFloat());
            if (animation.get("looping").getAsBoolean()) builder.looping();
            for (JsonElement element : animation.getAsJsonArray("bones")) {
                JsonObject bone = element.getAsJsonObject();
                builder.addBoneAnimation(bone.get("bone").getAsString(), transformation(bone.get("target").getAsString(), bone.getAsJsonArray("keyframes")));
            }
            out.put(entry.getKey(), builder.build());
        }
        return out;
    }

    private static Transformation transformation(String target, JsonArray keyframes) {
        Keyframe[] frames = new Keyframe[keyframes.size()];
        for (int i = 0; i < frames.length; i++) {
            JsonArray k = keyframes.get(i).getAsJsonArray();
            float x = number(k, 1), y = number(k, 2), z = number(k, 3);
            Vector3f value = switch (target) {
                case "rotate" -> AnimationHelper.createRotationalVector(x, y, z);
                case "translate" -> AnimationHelper.createTranslationalVector(x, y, z);
                default -> AnimationHelper.createScalingVector(x, y, z);
            };
            frames[i] = new Keyframe(number(k, 0), value, k.get(4).getAsInt() == 1 ? Transformation.Interpolations.CUBIC : Transformation.Interpolations.LINEAR);
        }
        return new Transformation(switch (target) {
            case "rotate" -> Transformation.Targets.ROTATE;
            case "translate" -> Transformation.Targets.TRANSLATE;
            default -> Transformation.Targets.SCALE;
        }, frames);
    }

    private static float number(JsonArray array, int index) {
        return array.get(index).getAsFloat();
    }
}
