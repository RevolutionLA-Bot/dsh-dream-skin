const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { buildSandbox, makeRequire, makeApplyContext, releaseAllIntervals, CODE } = require('./fixtures/page-sandbox.cjs');
const { buildSettingsPage } = require('./fixtures/settings-render.cjs');

after(releaseAllIntervals);

test('the settings section registers one scalable, decorative icon in the host seat', () => {
	const page = buildSettingsPage();
	const icon = page.registrations.filter((entry) => entry.desc.name === 'settings.section.icon');
	assert.equal(icon.length, 1);
	assert.equal(icon[0].desc.id, page.section.desc.id);
	assert.equal(icon[0].viaInject, 'settings.section.icon',
		'the icon must come out of the host-owned seat, not any inject() call that happens to register it');
	const element = icon[0].Component({ size: 20 });
	assert.equal(element.tag, 'svg');
	assert.equal(element.props.width, 20);
	assert.equal(element.props.height, 20);
	assert.equal(element.props['aria-hidden'], true);
	page.close();
});

test('the legacy icon hook yields to the slot and resumes only while its plugin is live', () => {
	const h = buildSandbox({});
	const entry = h.factory(makeRequire());
	const ctx = makeApplyContext(h);
	const originalInject = ctx.slots.inject;
	const originalRegister = ctx.slots.register;
	let activateIcon;
	let unregisters = 0;
	ctx.slots.inject = (name, factory) => {
		if (name === 'settings.section.icon') activateIcon = factory;
		else originalInject(name, factory);
	};
	ctx.slots.register = (descriptor, component) => {
		if (descriptor.name === 'settings.section.icon') {
			assert.equal(descriptor.id, 'dream-skin');
			assert.equal(typeof component, 'function');
			return () => { unregisters++; };
		}
		return originalRegister(descriptor, component);
	};
	entry.apply(ctx);
	assert.equal(h.window.__DSH_DREAM_SKIN_NAV__.armed, true);
	const registerIcon = ctx.slots.register;
	ctx.slots.register = () => { throw new Error('icon unavailable'); };
	assert.doesNotThrow(() => activateIcon());
	assert.equal(h.window.__DSH_DREAM_SKIN_NAV__.armed, true);
	ctx.slots.register = registerIcon;
	const removeIcon = activateIcon();
	assert.equal(h.window.__DSH_DREAM_SKIN_NAV__.armed, false);
	removeIcon();
	assert.equal(unregisters, 1);
	assert.equal(h.window.__DSH_DREAM_SKIN_NAV__.armed, true);
	const removeAgain = activateIcon();
	for (const dispose of ctx.disposers) dispose();
	removeAgain();
	assert.equal(unregisters, 2);
	assert.equal(h.window.__DSH_DREAM_SKIN_NAV__.armed, false);
});

test('a host with the icon seat stands the legacy hook down in the same apply() — with a reverse mutation', () => {
	// Adversarial review B-02: PR #2 flipped the smoke fixture's default to "seat present"
	// and then opted four legacy nav-hook contracts OUT of it. That left the actual
	// integration — apply() registering the icon AND retiring the DOM hook in one pass —
	// with no case that could fail. This one opts IN explicitly and proves it can fail.
	const h = buildSandbox({});
	const seen = [];
	const ctx = makeApplyContext(h);
	const baseRegister = ctx.slots.register;
	ctx.slots.register = (desc, Component) => {
		if (desc && desc.name === 'settings.section.icon') seen.push({ desc, Component });
		return baseRegister(desc, Component);
	};
	h.factory(makeRequire()).apply(ctx);
	assert.equal(seen.length, 1, 'the host seat received exactly one icon registration');
	assert.equal(seen[0].desc.id, 'dream-skin', 'and it is keyed to the settings section id');
	assert.equal(typeof seen[0].Component, 'function', 'with a real component, not a placeholder');
	assert.equal(h.window.__DSH_DREAM_SKIN_NAV__.armed, false,
		'a live seat must retire the legacy DOM hook during apply(), not on some later render');

	// Reverse mutation: delete ONLY the stand-down call inside the seat callback. The same
	// assertion above must then observe the hook still armed, or the green case is a tautology.
	const anchor = 'catch { return () => {}; }\n\t\t\t\t\tdisposeNavHook(navGeneration);';
	const mutated = CODE.replace(anchor, 'catch { return () => {}; }\n\t\t\t\t\tvoid 0;');
	assert.notEqual(mutated, CODE, 'the stand-down call must be present in the shipped bundle');
	const h2 = buildSandbox({ code: mutated });
	h2.factory(makeRequire()).apply(makeApplyContext(h2));
	assert.equal(h2.window.__DSH_DREAM_SKIN_NAV__.armed, true,
		'without the stand-down the legacy hook stays armed — the green case above is load-bearing');
});
