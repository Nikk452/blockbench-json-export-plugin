(function () {
	'use strict';

	const ID = 'model_animation_json';
	const CHANNELS = {rotation: 'rotate', position: 'translate', scale: 'scale'};
	const lastPath = {};
	let action;

	function round(value) {
		const r = Math.round(value * 10000) / 10000;
		return r === 0 ? 0 : r;
	}

	function radians(degrees) {
		return degrees * Math.PI / 180;
	}

	/** Relative to its parent; the game's y axis points down and starts 24 pixels up. */
	function pivotOf(origin, parentOrigin) {
		return parentOrigin
			? [-(origin[0] - parentOrigin[0]), -(origin[1] - parentOrigin[1]), origin[2] - parentOrigin[2]].map(round)
			: [-origin[0], 24 - origin[1], origin[2]].map(round);
	}

	function rotationOf(rotation) {
		return [-radians(rotation[0]), -radians(rotation[1]), radians(rotation[2])].map(round);
	}

	function cubeData(cube, origin) {
		return [
			Math.floor(cube.uv_offset[0]), Math.floor(cube.uv_offset[1]),
			round(origin[0] - cube.to[0]), round(origin[1] - cube.to[1]), round(cube.from[2] - origin[2]),
			round(cube.to[0] - cube.from[0]), round(cube.to[1] - cube.from[1]), round(cube.to[2] - cube.from[2]),
			round(cube.inflate || 0), cube.mirror_uv ? 1 : 0
		];
	}

	function isRotated(cube) {
		return cube.rotation.some(angle => angle !== 0);
	}

	/** Every bone, parents first. A rotated cube gets a bone of its own: the game can only turn whole bones. */
	function compileParts() {
		const parts = [];
		const names = new Set(Group.all.map(group => group.name));

		function uniqueName(base) {
			let name = base;
			for (let i = 2; names.has(name); i++) name = base + '_' + i;
			names.add(name);
			return name;
		}

		function add(name, parentName, pivot, rotation, origin, cubes) {
			parts.push([name, parentName, pivot, rotation, cubes.filter(cube => !isRotated(cube)).map(cube => cubeData(cube, origin))]);
			for (const cube of cubes.filter(isRotated)) {
				parts.push([uniqueName(cube.name + '_r1'), name, pivotOf(cube.origin, origin), rotationOf(cube.rotation), [cubeData(cube, cube.origin)]]);
			}
		}

		function exportedCubes(nodes) {
			return nodes.filter(node => node instanceof Cube && node.export !== false);
		}

		function addGroup(group, parent) {
			if (group.export === false) return;
			add(group.name, parent ? parent.name : null, pivotOf(group.origin, parent && parent.origin), rotationOf(group.rotation), group.origin, exportedCubes(group.children));
			group.children.filter(node => node instanceof Group).forEach(child => addGroup(child, group));
		}

		Outliner.root.filter(node => node instanceof Group).forEach(group => addGroup(group, null));
		const loose = exportedCubes(Outliner.root);
		if (loose.length) add(uniqueName('bb_main'), null, [0, 24, 0], [0, 0, 0], [0, 0, 0], loose);
		return parts;
	}

	function compileChannel(channel, keyframes) {
		const out = [];

		function push(time, keyframe, point, smooth) {
			const value = ['x', 'y', 'z'].map(axis => keyframe.calc(axis, point));
			if (channel !== 'scale') value[0] = -value[0];
			if (channel === 'rotation') value[1] = -value[1];
			out.push([round(time), ...value.map(round), smooth ? 1 : 0]);
		}

		const sorted = keyframes.slice().sort((a, b) => a.time - b.time);
		sorted.forEach((keyframe, i) => {
			const smooth = keyframe.interpolation === 'catmullrom' || keyframe.interpolation === 'bezier';
			push(keyframe.time, keyframe, 0, smooth);
			if (keyframe.data_points[1]) {
				push(keyframe.time + 0.001, keyframe, 1, smooth);
			} else if (keyframe.interpolation === 'step' && sorted[i + 1]) {
				push(sorted[i + 1].time - 0.001, keyframe, 0, false);
			}
		});
		return out;
	}

	function compileAnimations(boneNames) {
		const animations = {};
		for (const animation of Animation.all) {
			const bones = [];
			for (const animator of Object.values(animation.animators)) {
				if (!(animator instanceof BoneAnimator) || !boneNames.has(animator.name)) continue;
				for (const channel in CHANNELS) {
					if (animator[channel] && animator[channel].length) {
						bones.push({bone: animator.name, target: CHANNELS[channel], keyframes: compileChannel(channel, animator[channel])});
					}
				}
			}
			animations[shortName(animation.name)] = {length: round(animation.length), looping: animation.loop === 'loop', bones};
		}
		return animations;
	}

	/** "animation.fox.walk" is "walk" in the file. */
	function shortName(name) {
		return name.split('.').pop();
	}

	function compile() {
		const parts = compileParts();
		return {
			texture: [Project.texture_width, Project.texture_height],
			parts,
			animations: compileAnimations(new Set(parts.map(part => part[0])))
		};
	}

	/** What would be lost without a word: two animations under one short name, two bones under one name. */
	function problems() {
		const twice = names => [...new Set(names.filter((name, i) => names.indexOf(name) !== i))];
		const out = twice(Animation.all.map(animation => shortName(animation.name))).map(name => `Two animations are named "${name}"`);
		return out.concat(twice(Group.all.filter(group => group.export !== false).map(group => group.name)).map(name => `Two bones are named "${name}"`));
	}

	function exportModel() {
		const found = problems();
		if (found.length) {
			Blockbench.showMessageBox({title: 'Model and Animation JSON', icon: 'warning', message: found.join('\n\n')});
			return;
		}
		const uuid = Project.uuid;
		Blockbench.export({
			resource_id: ID,
			type: 'Model and Animation JSON',
			extensions: ['json'],
			name: Project.geometry_name || Project.name || 'model',
			startpath: lastPath[uuid],
			content: JSON.stringify(compile())
		}, path => {
			if (path) lastPath[uuid] = path;
		});
	}

	Plugin.register(ID, {
		title: 'Model and Animation JSON',
		author: 'Nikk452',
		description: 'Exports a Modded Entity with its animations as one JSON file that a Fabric mod loads while the game runs, with no Java class per model.',
		icon: 'data_object',
		version: '1.0.0',
		min_version: '5.0.0',
		variant: 'both',
		tags: ['Minecraft: Java Edition', 'Animation', 'Exporter'],
		onload() {
			action = new Action('export_' + ID, {
				name: 'Export Model and Animation JSON',
				description: 'Model and animations in one JSON file, loaded by JsonModels.java',
				icon: 'data_object',
				category: 'file',
				condition: () => Format && Format.id === 'modded_entity',
				click: exportModel
			});
			action.compile = compile;
			MenuBar.addAction(action, 'file.export');
		},
		onunload() {
			action.delete();
		}
	});
})();
