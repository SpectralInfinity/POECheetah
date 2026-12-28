-- Runs Path of Building headless inside POE Cheetah (design doc §5.1).
-- Called once with the PoB folder (holding src/ and runtime/lua/) and the
-- zlib functions implemented in Rust, and the metatable that makes a table
-- serialize as a JSON array even when empty; returns the engine's API table.
local pobDir, inflate, deflate, arrayMeta = ...
local function array(t) return setmetatable(t, arrayMeta) end
local srcDir = pobDir .. "/src/"
package.path = srcDir .. "?.lua;" .. pobDir .. "/runtime/lua/?.lua;" .. pobDir .. "/runtime/lua/?/init.lua;" .. package.path

-- PoB opens its files by relative path. Resolve them against src/ instead of
-- changing the app's working directory.
local function resolve(path)
	if type(path) ~= "string" or path:match("^/") or path:match("^%a:[/\\]") or path:match("^\\\\") then
		return path
	end
	return srcDir .. path
end
local rawLoadfile, rawOpen, rawLines = loadfile, io.open, io.lines
-- PoB's entry scripts start with a "#@" line for its own launcher. LuaJIT only
-- skips a first line that starts with "#!", so load those files without it.
function loadfile(path, ...)
	local file = path and rawOpen(resolve(path), "rb")
	if file and file:read(1) == "#" then
		file:read("*l")
		local text = "\n" .. file:read("*a")
		file:close()
		return loadstring(text, "@" .. resolve(path))
	end
	if file then file:close() end
	return rawLoadfile(resolve(path), ...)
end
function dofile(path) return assert(loadfile(path))() end
io.open = function(path, ...) return rawOpen(resolve(path), ...) end
io.lines = function(path, ...)
	if path == nil then return rawLines() end
	return rawLines(resolve(path), ...)
end
-- PoB reads command-line arguments from `arg`, as the luajit binary provides.
arg = {}
-- The wrapper waits for Enter after a startup error; there's no console here.
io.read = function() return nil end

-- Keep PoB's console output for error messages instead of printing it.
local messages = {}
print = function(...)
	local parts = {}
	for i = 1, select("#", ...) do parts[i] = tostring((select(i, ...))) end
	messages[#messages + 1] = table.concat(parts, "\t")
	if #messages > 200 then table.remove(messages, 1) end
end

-- HeadlessWrapper.lua defines Inflate/Deflate as stubs that return "", which
-- silently drops timeless jewel data. Keep the real ones in place.
-- It also keeps PoB's main object in a local; catch it as it's set.
local zlib = { Inflate = inflate, Deflate = deflate }
local mainObject
setmetatable(_G, {
	__index = function(_, key) return zlib[key] end,
	__newindex = function(t, key, value)
		if zlib[key] ~= nil then return end
		if key == "SetMainObject" then
			local setMainObject = value
			value = function(obj)
				mainObject = obj
				return setMainObject(obj)
			end
		end
		rawset(t, key, value)
	end,
})

dofile("HeadlessWrapper.lua")
if not mainObject or mainObject.promptMsg then
	error(tostring(mainObject and mainObject.promptMsg or table.concat(messages, "\n")), 0)
end

-- The same engine runs either game's Path of Building: PoE1's, or the PoE2 fork
-- (src-tauri/pob2). They share their structure; what differs is asked for here.
local poe2 = (APP_NAME or ""):find("PoE2", 1, true) ~= nil

local api = {}

local function mainSkillName()
	local ok, name = pcall(function()
		return build.calcsTab.mainEnv.player.mainSkill.activeEffect.grantedEffect.name
	end)
	return ok and name or nil
end

--- The minions' damage when the main skill is a minion skill (design doc §7,
--- row 7d): PoB keeps it in `output.Minion`, per minion, and the player's own
--- CombinedDPS is 0. Returns per-minion DPS and the number of minions at once
--- (PoB's active minion limit), or nil when the build deals damage itself.
local function minionDamage(output)
	local m = type(output.Minion) == "table" and output.Minion
	if not m or (output.CombinedDPS or 0) > 0 then return nil end
	local dps = m.CombinedDPS or m.TotalDPS
	if type(dps) ~= "number" or dps ~= dps or dps <= 0 then return nil end
	return dps, math.max(1, output.ActiveMinionLimit or 1)
end

--- Adds the minions' damage: `CombinedDPS` becomes theirs (per minion times
--- the active limit), so every advisor ranks a minion build by it, and
--- `MinionDPS`, `MinionCount` and `MinionDamage` (1) say so.
local function withMinions(stats, output)
	local dps, count = minionDamage(output)
	if dps then
		stats.CombinedDPS = dps * count
		stats.MinionDPS = dps
		stats.MinionCount = count
		stats.MinionDamage = 1
	end
	return stats
end

--- The weapon set in use (PoE2 can have a third).
local function activeWeaponSet()
	local set = build.itemsTab.activeItemSet
	return set.weaponSet or (set.useSecondWeaponSet and 2 or 1)
end

local function numericStats(output)
	local stats = {}
	for key, value in pairs(output) do
		if type(value) == "number" and value == value and value ~= math.huge and value ~= -math.huge then
			stats[key] = value
		end
	end
	return withMinions(stats, output)
end

--- 1 when the main skill raises minions but PoB has none to calculate (e.g.
--- Raise Spectre with no spectre chosen): its damage is unknown, not zero.
local function minionMissing()
	local ok, missing = pcall(function()
		local skill = build.calcsTab.mainEnv.player.mainSkill
		return skill.skillFlags.minion and not skill.minion
	end)
	return ok and missing and 1 or nil
end

local loadedXml

--- Only the current passive tree is downloaded (scripts/fetch-pob.sh). A build
--- saved on an older tree loads on the current one, as PoB's "Convert" button
--- does: nodes keep their ids; ones the new tree dropped are left out.
local function onShippedTree(xmlText)
	return (xmlText:gsub('treeVersion="([%w_]+)"', function(version)
		local file = io.open("TreeData/" .. version .. "/tree.lua", "r")
		if file then
			file:close()
			return nil
		end
		return 'treeVersion="' .. latestTreeVersion .. '"'
	end))
end

local function load(xmlText)
	messages = {}
	loadedXml = nil
	mainObject.promptMsg = nil
	xmlText = onShippedTree(xmlText)
	loadBuildFromXML(xmlText, "POE Cheetah")
	if mainObject.promptMsg then
		local msg = mainObject.promptMsg
		mainObject.promptMsg = nil
		error(tostring(msg), 0)
	end
	loadedXml = xmlText
end

--- Loads build XML and returns PoB's numeric main output (what its sidebar and
--- Calcs tab show), the main skill and PoB's console messages.
--- The bundled PoB release (scripts/fetch-pob.sh writes it next to src/), so
--- saved numbers can say which PoB calculated them (patch impact, §3.10).
local pobVersion = (function()
	local file = io.open("../VERSION", "r")
	if not file then return nil end
	local v = file:read("*l")
	file:close()
	return v
end)()

--- PoE2's Path of Building keeps the campaign's permanent rewards (Spirit,
--- resistances, life) as tree nodes that have to be allocated; codes from
--- before v0.27 lack them. How many aren't; nil for PoE1.
local function questRewardsMissing()
	if not poe2 then return nil end
	local missing = 0
	for _, node in pairs(build.spec.nodes) do
		if node.isQuestReward and not node.alloc then missing = missing + 1 end
	end
	return missing
end

--- PoE2: passives with a choice of effects where the code doesn't say which was
--- picked. PoB then counts every option at once, even ones that exclude each
--- other. How many there are; nil for PoE1.
local function choicesMissing()
	if not poe2 then return nil end
	local missing = 0
	for id, node in pairs(build.spec.allocNodes) do
		if node.isMultipleChoiceVariant and not build.spec.hashOverrides[id] then missing = missing + 1 end
	end
	return missing
end

function api.loadBuild(xmlText)
	load(xmlText)
	local stats = numericStats(build.calcsTab.mainOutput)
	stats.QuestRewardsMissing = questRewardsMissing()
	stats.ChoicesMissing = choicesMissing()
	stats.MinionMissing = minionMissing()
	return { stats = stats, mainSkill = mainSkillName(), messages = messages, pobVersion = pobVersion }
end

--- Calculates the build with an item (its text as copied in game or from the
--- trade site) in each slot it fits, as PoB's item tooltip compare does, with
--- the config in `mode` (see `modeChanges`).
local inMode -- defined with the analysis below
function api.tryItem(xmlText, itemText, mode)
	if xmlText ~= loadedXml then load(xmlText) end
	local item = new("Item"):Item((itemText:gsub("\r\n", "\n"):gsub("^%s+", "")))
	if not item.base then
		error("Path of Building couldn't read that item. Copy it with Ctrl+C in game or from the trade site.", 0)
	end
	item:NormaliseQuality()
	return inMode(mode or "configured", function()
		local itemsTab = build.itemsTab
		itemsTab:UpdateSockets()
		local calcFunc, calcBase = build.calcsTab:GetMiscCalculator()
		local weaponSet = activeWeaponSet()
		local slots = {}
		for slotName, slot in pairs(itemsTab.slots) do
			if itemsTab:IsItemValidForSlot(item, slotName) and not slot.inactive
				and (not slot.weaponSet or slot.weaponSet == weaponSet) and slot.shown() then
				local current = itemsTab.items[slot.selItemId]
				local output = calcFunc({ repSlotName = slotName, repItem = item })
				slots[#slots + 1] = {
					slot = slot.label or slotName,
					replaces = current and current.name or nil,
					stats = numericStats(output),
				}
			end
		end
		table.sort(slots, function(a, b) return a.slot < b.slot end)
		return {
			item = item.name,
			requiredLevel = item.requirements and item.requirements.level or nil,
			before = numericStats(calcBase),
			slots = slots,
		}
	end)
end

-- Analysis (design doc §3.9): recalculate the loaded build under other
-- settings and gem choices, then restore it exactly.

local configOptions = LoadModule("Modules/ConfigOptions")

local function recalc()
	build.configTab:BuildModList()
	build.buildFlag = true
	runCallback("OnFrame")
end

local function pick(output, keys)
	local out = {}
	for _, key in ipairs(keys) do
		local value = output[key]
		if type(value) == "number" and value == value and value ~= math.huge and value ~= -math.huge then
			out[key] = value
		end
	end
	return withMinions(out, output)
end

--- The build's DPS, the minions' for a minion skill.
local function dpsOf(output)
	return pick(output, { "CombinedDPS" }).CombinedDPS or 0
end

local DEFENCE_KEYS = { "TotalEHP", "PhysicalMaximumHitTaken", "FireMaximumHitTaken", "ColdMaximumHitTaken",
	"LightningMaximumHitTaken", "ChaosMaximumHitTaken" }
local SCORE_KEYS = { "CombinedDPS", "TotalEHP" }

--- Config options PoB lists under "When In Combat" and "For Effective DPS":
--- the situational assumptions players tick to see higher numbers.
local function assumptionOptions()
	local options, section = {}, nil
	for _, opt in ipairs(configOptions) do
		if opt.section then
			section = opt.section
		elseif opt.var and (section == "When In Combat" or section == "For Effective DPS") then
			options[#options + 1] = opt
		end
	end
	return options
end

local function optionLabel(opt)
	return ((opt.label or opt.var):gsub("%^%x", ""):gsub("%^x%x%x%x%x%x%x", ""):gsub(":$", ""))
end

local function listLabel(opt, value)
	for _, entry in ipairs(opt.list or {}) do
		if entry.val == value then return entry.label end
	end
	return tostring(value)
end

local function findOption(var)
	for _, opt in ipairs(configOptions) do
		if opt.var == var then return opt end
	end
end

--- With the build's settings changed, run `fn` and return its result.
--- `changes` maps config vars to values; false clears a var (PoB default).
local function withConfig(original, changes, fn)
	local input = build.configTab.input
	wipeTable(input)
	for k, v in pairs(original) do input[k] = v end
	for k, v in pairs(changes) do
		if v == false then input[k] = nil else input[k] = v end
	end
	recalc()
	return fn(build.calcsTab.mainOutput)
end

local function mainSocketGroup()
	return build.skillsTab.socketGroupList[build.mainSocketGroup]
end

local function supportName(gem)
	return gem.gemData and gem.gemData.name or gem.nameSpec
end

--- Ranks support gems for the main skill: what each current support is worth,
--- then the best replacements for the least valuable one.
local function rankSupports(maxCandidates)
	local group = mainSocketGroup()
	local mainSkill = build.calcsTab.mainEnv.player.mainSkill
	if not group or not mainSkill then return nil end
	local base = dpsOf(build.calcsTab.mainOutput)
	if base <= 0 then return nil end

	local current, inGroup = {}, {}
	for _, gem in ipairs(group.gemList) do
		if gem.gemData then inGroup[gem.gemData.name] = true end
		if gem.enabled ~= false and gem.gemData and gem.gemData.grantedEffect and gem.gemData.grantedEffect.support then
			gem.enabled = false
			recalc()
			current[#current + 1] = { gem = gem, name = supportName(gem), dpsWithout = dpsOf(build.calcsTab.mainOutput) }
			gem.enabled = true
		end
	end
	recalc()
	if #current == 0 then return nil end
	table.sort(current, function(a, b) return a.dpsWithout > b.dpsWithout end)
	local weakest = current[1]

	local candidates = {}
	local gem = weakest.gem
	local saved = { gemId = gem.gemId, skillId = gem.skillId, level = gem.level, quality = gem.quality }
	for gemId, gemData in pairs(build.data.gems) do
		local effect = gemData.grantedEffect
		if effect and effect.support and not inGroup[gemData.name] and not effect.unsupported
			and not gemData.name:match("^Vaal") and calcLib.canGrantedEffectSupportActiveSkill(effect, mainSkill) then
			gem.gemId, gem.skillId = gemId, nil
			build.skillsTab:ProcessSocketGroup(group)
			gem.level = gemData.naturalMaxLevel or 20
			gem.quality = 0
			recalc()
			local out = build.calcsTab.mainOutput
			local candidate = { name = gemData.name, level = gem.level, stats = pick(out, SCORE_KEYS) }
			-- PoE2: lineage supports are traded; the others are cut from uncut gems.
			if poe2 then candidate.lineage = effect.isLineage == true end
			candidates[#candidates + 1] = candidate
		end
	end
	gem.gemId, gem.skillId, gem.level, gem.quality = saved.gemId, saved.skillId, saved.level, saved.quality
	build.skillsTab:ProcessSocketGroup(group)
	recalc()

	table.sort(candidates, function(a, b) return (a.stats.CombinedDPS or 0) > (b.stats.CombinedDPS or 0) end)
	local top = {}
	for i = 1, math.min(maxCandidates, #candidates) do top[i] = candidates[i] end
	local values = {}
	for i, c in ipairs(current) do values[i] = { name = c.name, dpsWithout = c.dpsWithout } end
	return { baseDps = base, current = values, replacing = weakest.name, candidates = top }
end

--- Each pantheon god's stats; nil in PoE2, which has no pantheon.
local function rankPantheon(original, var)
	local opt = findOption(var)
	if not opt then return nil end
	local results = {}
	for _, entry in ipairs(opt.list) do
		if entry.val ~= "None" then
			results[#results + 1] = withConfig(original, { [var] = entry.val }, function(out)
				return { value = entry.val, label = entry.label, stats = pick(out, DEFENCE_KEYS) }
			end)
		end
	end
	return { current = original[var] or "None", options = results }
end

--- The situational assumptions set in the build (`original` config input):
--- the changes that clear them and their labels.
local function conservativeChanges(original)
	local cleared, changes = {}, {}
	for _, opt in ipairs(assumptionOptions()) do
		local value = original[opt.var]
		if opt.type ~= "list" and value ~= nil and value ~= false and value ~= 0 and value ~= ""
			and value ~= opt.defaultState then
			changes[opt.var] = false
			cleared[#cleared + 1] = opt.type == "check" and optionLabel(opt)
				or (optionLabel(opt) .. ": " .. tostring(value))
		end
	end
	return changes, cleared
end

--- Config changes for a calculation mode: "configured" (the build as set),
--- "conservative" (situational assumptions cleared) or "boss" (cleared, and
--- the enemy an uber pinnacle boss).
local function modeChanges(original, mode)
	if mode == "conservative" or mode == "boss" then
		local changes = conservativeChanges(original)
		if mode == "boss" then changes.enemyIsBoss = "Uber" end
		return changes
	elseif mode == nil or mode == "configured" then
		return {}
	end
	error("Unknown calculation mode: " .. tostring(mode), 0)
end

--- Runs `fn` with the loaded build's config switched to `mode`, then restores
--- the build exactly, even when `fn` fails.
function inMode(mode, fn)
	local input = build.configTab.input
	local original = copyTable(input)
	local ok, result = pcall(function()
		local changes = modeChanges(original, mode)
		if next(changes) then withConfig(original, changes, function() end) end
		return fn(original)
	end)
	wipeTable(input)
	for k, v in pairs(original) do input[k] = v end
	recalc()
	if not ok then error(result, 0) end
	return result
end

--- Honest DPS, boss check, pantheon and support gem ranking for build XML.
--- Supports are ranked in `mode` (see `modeChanges`).
function api.analyse(xmlText, mode)
	if xmlText ~= loadedXml then load(xmlText) end
	return inMode("configured", function(original)
		local configured = numericStats(build.calcsTab.mainOutput)
		local changes, cleared = conservativeChanges(original)
		local conservative = withConfig(original, changes, numericStats)

		local bossOpt = findOption("enemyIsBoss")
		local bossNow = original.enemyIsBoss or bossOpt.list[bossOpt.defaultIndex].val
		local uber = withConfig(original, modeChanges(original, "boss"), numericStats)

		local major = rankPantheon(original, "pantheonMajorGod")
		local minor = rankPantheon(original, "pantheonMinorGod")

		withConfig(original, modeChanges(original, mode), function() end)
		local supports = rankSupports(40)

		return {
			configured = configured,
			conservative = conservative,
			cleared = cleared,
			enemyIsBoss = listLabel(bossOpt, bossNow),
			uber = uber,
			pantheonMajor = major,
			pantheonMinor = minor,
			supports = supports,
			mode = mode or "configured",
		}
	end)
end

local passivesNow

-- Passive advisor (design doc §3.1): every passive worth considering,
-- calculated with the nodes on its path, as PoB's tree tooltip does.

local PASSIVE_KEYS = { "CombinedDPS", "TotalEHP", "Life", "EnergyShield", "Mana", "Armour", "Evasion",
	"EffectiveBlockChance", "EffectiveSpellBlockChance", "EffectiveSpellSuppressionChance",
	"FireResist", "ColdResist", "LightningResist", "ChaosResist",
	"PhysicalMaximumHitTaken", "FireMaximumHitTaken", "ColdMaximumHitTaken", "LightningMaximumHitTaken",
	"ChaosMaximumHitTaken" }
-- Notables and keystones up to this many points away; other nodes only when adjacent.
local MAX_NOTABLE_DISTANCE = 4

local function nodeLines(node)
	local lines = array({})
	for _, line in ipairs(node.sd or {}) do lines[#lines + 1] = line end
	return lines
end

--- A mastery effect as a node PoB can allocate in place of the mastery node.
local function masteryEffectNode(node, effect)
	local effectNode = { id = node.id, type = node.type, name = node.name, sd = {} }
	for i, line in ipairs(effect.sd or {}) do effectNode.sd[i] = line end
	build.spec.tree:ProcessStats(effectNode)
	return effectNode
end

--- Mastery effects `node` may take: those not already chosen on another node of its kind.
local function freeMasteryEffects(node)
	local spec = build.spec
	local effects = {}
	for _, entry in ipairs(node.masteryEffects or {}) do
		local takenBy = isValueInTable(spec.masterySelections, entry.effect)
		local effect = spec.tree.masteryEffects[entry.effect]
		if effect and (not takenBy or takenBy == node.id) then effects[#effects + 1] = effect end
	end
	return effects
end

--- A node's PassiveSkills id (e.g. "strength89"), which PoE2's build planner knows it by.
local function plannerId(node)
	local treeNode = build.spec.tree.nodes[node.id]
	return treeNode and treeNode.stringId or node.stringId
end

--- The build's tree for PoE2's in-game build planner (design doc §3.22): the
--- allocated passives a player spends points on, with their weapon set and
--- the attribute or option chosen; nil for PoE1.
local function plannerTree()
	if not poe2 then return nil end
	local spec = build.spec
	local allocated = array({})
	for id, node in pairs(spec.allocNodes) do
		local stringId = plannerId(node)
		if stringId and node.type ~= "ClassStart" and node.type ~= "AscendClassStart"
			and not node.isQuestReward and not node.isFreeAllocate then
			local override = spec.hashOverrides[id]
			local choice = override and override.dn
			-- An option's name can say nothing ("Choice of Power"); its last line is what sets it apart.
			if choice and not node.isAttribute and override.sd and #override.sd > 0 then
				choice = choice .. " (" .. override.sd[#override.sd] .. ")"
			end
			local mode = node.allocMode or 0
			allocated[#allocated + 1] = { id = stringId, weaponSet = mode > 0 and mode or nil,
				choice = choice }
		end
	end
	table.sort(allocated, function(a, b) return a.id < b.id end)
	local class = spec.tree.classes[spec.curClassId]
	local ascendancy = class and class.classes[spec.curAscendClassId]
	return { ascendancy = ascendancy and ascendancy.internalId or nil, allocated = allocated }
end

--- Unallocated nodes on the way to `node`, as PoB paths them (the node included).
local function pathTo(node)
	local nodes, via = {}, array({})
	for _, n in ipairs(node.path or {}) do
		if not n.alloc then
			nodes[n] = true
			if n ~= node then via[#via + 1] = n.dn end
		end
	end
	return nodes, via
end

--- Passives to allocate next, each with the stats after taking it and the
--- nodes on its path; free swaps for allocated masteries; points spent.
function api.passives(xmlText, mode)
	if xmlText ~= loadedXml then load(xmlText) end
	return inMode(mode, passivesNow)
end

passivesNow = function()
	local spec = build.spec
	local granted = build.calcsTab.mainEnv.grantedPassives
	local calcFunc, calcBase = build.calcsTab:GetMiscCalculator()
	local used, ascUsed, _, _, set1, set2, set3 = spec:CountAllocNodes()
	if poe2 then
		-- A weapon set point buys a passive in every set: only the fullest set costs points.
		used = used - (set1 + set2 + set3 - math.max(set1, set2, set3))
	end
	--- PoE2 nodes that can't be chosen freely: campaign rewards, and nodes
	--- another passive or class unlocks.
	local function locked(node)
		if not poe2 then return false end
		return node.isQuestReward or node.isFreeAllocate
			or (node.unlockConstraint and not build.treeTab.viewer:checkUnlockConstraints(build, node))
			or (node.variantRequirement and not spec:IsNodeVariantVisible(node))
	end
	local candidates, swaps = array({}), array({})
	local cache = {}

	--- Planner ids of the passives to allocate for `node`, the node last.
	local function plannerPath(node)
		local ids = array({})
		for _, n in ipairs(node.path or {}) do
			if not n.alloc and n ~= node then ids[#ids + 1] = plannerId(n) end
		end
		ids[#ids + 1] = plannerId(node)
		return ids
	end

	--- Calculates `entry` (a candidate) with `override` and adds it to `list`.
	local function add(list, entry, override)
		entry.via = entry.via or array({})
		if poe2 then entry.path = plannerPath(spec.nodes[entry.id]) end
		entry.stats = pick(calcFunc(override), PASSIVE_KEYS)
		list[#list + 1] = entry
	end

	for _, node in pairs(spec.nodes) do
		local dist = node.pathDist or 1000
		local eligible = not node.alloc and node.modKey ~= "" and not granted[node.id] and node.path
			and dist >= 1 and node.type ~= "ClassStart" and node.type ~= "AscendClassStart" and node.type ~= "Socket"
			and not locked(node)
		if eligible and node.ascendancyName then
			-- Ascendancy notables for the character's own ascendancy, within its free points.
			-- One option of a PoE2 choice notable costs nothing beyond the notable itself.
			local points = node.isMultipleChoiceOption and dist - 1 or dist
			if node.type == "Notable" and node.ascendancyName == spec.curAscendClassName and points <= 8 - ascUsed then
				local nodes, via = pathTo(node)
				add(candidates, { id = node.id, kind = "ascendancy", name = node.dn, lines = nodeLines(node), points = points, via = via },
					{ addNodes = nodes })
			end
		elseif eligible and node.type == "Mastery" then
			if dist == 1 then
				for _, effect in ipairs(freeMasteryEffects(node)) do
					local effectNode = masteryEffectNode(node, effect)
					add(candidates, { id = node.id, kind = "mastery", name = node.dn, lines = nodeLines(effectNode), points = 1 },
						{ addNodes = { [effectNode] = true } })
				end
			end
		elseif eligible and (dist == 1 or ((node.type == "Notable" or node.type == "Keystone") and dist <= MAX_NOTABLE_DISTANCE)) then
			local kind = node.type == "Keystone" and "keystone" or node.type == "Notable" and "notable" or "small"
			if dist == 1 then
				-- Nodes with identical stats calculate identically.
				if not cache[node.modKey] then
					cache[node.modKey] = pick(calcFunc({ addNodes = { [node] = true } }), PASSIVE_KEYS)
				end
				candidates[#candidates + 1] = { id = node.id, kind = kind, name = node.dn, lines = nodeLines(node),
					points = 1, via = array({}), path = poe2 and plannerPath(node) or nil, stats = cache[node.modKey] }
			else
				local nodes, via = pathTo(node)
				add(candidates, { id = node.id, kind = kind, name = node.dn, lines = nodeLines(node), points = dist, via = via },
					{ addNodes = nodes })
			end
		elseif node.alloc and node.type == "Mastery" and not granted[node.id] then
			-- Allocated mastery: every other effect it could take instead, for no points.
			local current = spec.masterySelections[node.id]
			for _, effect in ipairs(freeMasteryEffects(node)) do
				if effect.id ~= current then
					local effectNode = masteryEffectNode(node, effect)
					add(swaps, { id = node.id, kind = "swap", name = node.dn, lines = nodeLines(effectNode), points = 0,
						replaces = nodeLines(node) }, { addNodes = { [effectNode] = true }, removeNodes = { [node] = true } })
				end
			end
		end
	end

	local function order(a, b) return a.id < b.id or (a.id == b.id and (a.lines[1] or "") < (b.lines[1] or "")) end
	table.sort(candidates, order)
	table.sort(swaps, order)
	return {
		before = pick(calcBase, PASSIVE_KEYS),
		level = build.characterLevel,
		pointsUsed = used,
		extraPoints = build.calcsTab.mainOutput.ExtraPoints or 0,
		ascendancyUsed = ascUsed,
		-- Every allocated node's name (keystones, notables, ascendancy and timeless ones).
		allocated = (function()
			local names = array({})
			for _, node in pairs(build.spec.allocNodes) do
				if node.dn and node.type ~= "Normal" then names[#names + 1] = node.dn end
			end
			table.sort(names)
			return names
		end)(),
		candidates = candidates,
		masterySwaps = swaps,
		planner = plannerTree(),
	}
end

-- Item upgrade advisor (design doc §3.2): unique items tried in every slot
-- they fit, flask mods ranked, and PoB's weighted rare search per slot.

local ITEM_KEYS = { "Str", "Dex", "Int", "ReqStr", "ReqDex", "ReqInt",
	-- Uncapped: an item that overcaps a resistance leaves room for one that lowers it (budget sets).
	"FireResistTotal", "ColdResistTotal", "LightningResistTotal", "ChaosResistTotal" }
for _, key in ipairs(PASSIVE_KEYS) do ITEM_KEYS[#ITEM_KEYS + 1] = key end

--- Equipment slots of the active weapon set that hold or can hold an item.
local function activeSlots()
	local itemsTab = build.itemsTab
	local weaponSet = activeWeaponSet()
	local slots = {}
	for slotName, slot in pairs(itemsTab.slots) do
		if not slot.inactive and (not slot.weaponSet or slot.weaponSet == weaponSet) and slot.shown() then
			slots[slotName] = slot
		end
	end
	return slots
end

local function linkCount(item)
	if poe2 then return 0 end -- PoE2 gear has rune sockets, no links
	local best, run, group = 0, 0, nil
	for _, socket in ipairs(item and item.sockets or {}) do
		if socket.group == group then run = run + 1 else run, group = 1, socket.group end
		if run > best then best = run end
	end
	return best
end

--- PoB's unique items by title (a title can have several bases, e.g. Precursor's Emblem).
local uniquesByTitle
local function loadUniques()
	local guard = 0
	while main.uniqueDB.loading and guard < 10000 do
		runCallback("OnFrame")
		guard = guard + 1
	end
	if not uniquesByTitle then
		uniquesByTitle = {}
		for _, item in pairs(main.uniqueDB.list) do
			local title = item.title or item.name
			uniquesByTitle[title] = uniquesByTitle[title] or {}
			table.insert(uniquesByTitle[title], item)
		end
	end
	return uniquesByTitle
end

--- Cluster and timeless jewels change the tree; PoB's calculator alone can't place them.
local function triable(item)
	local base = item.baseName or ""
	return not item.clusterJewel and not base:match("Cluster Jewel") and not base:match("Timeless Jewel")
end

--- For each flask slot holding a non-unique flask: the build with the same
--- base and no mods (`plain`), and with each prefix and suffix alone (the best
--- tier the character's level allows, best roll).
--- PoE1 only: PoE2's life and mana flasks change nothing Path of Building ranks.
local function rankFlasks(calcFunc, slots)
	local results = array({})
	if poe2 then return results end
	local level = build.characterLevel
	for slotName, slot in pairs(slots) do
		local current = build.itemsTab.items[slot.selItemId]
		if slotName:match("^Flask") and current and current.type == "Flask" and current.rarity ~= "UNIQUE" and current.base then
			local function flask(prefix, suffix)
				local raw = "Rarity: MAGIC\n" .. current.baseName .. "\nCrafted: true\n"
					.. "Prefix: {range:1}" .. (prefix or "None") .. "\nSuffix: {range:1}" .. (suffix or "None") .. "\n"
					.. "Quality: " .. tostring(current.quality or 0)
				local item = new("Item"):Item(raw)
				item:Craft()
				return item
			end
			local plain = flask()
			-- Best tier per mod group the character's level allows.
			local best = {}
			for modId, mod in pairs(plain.affixes or {}) do
				if (mod.type == "Prefix" or mod.type == "Suffix") and (mod.level or 0) <= level
					and plain:GetModSpawnWeight(mod) > 0 then
					local key = mod.type .. ":" .. (mod.group or modId)
					if not best[key] or (best[key].mod.level or 0) < (mod.level or 0) then
						best[key] = { modId = modId, mod = mod }
					end
				end
			end
			local options = { Prefix = {}, Suffix = {} }
			for _, entry in pairs(best) do
				local item = entry.mod.type == "Prefix" and flask(entry.modId, nil) or flask(nil, entry.modId)
				local list = options[entry.mod.type]
				list[#list + 1] = { modId = entry.modId, lines = array({ unpack(entry.mod) }),
					stats = pick(calcFunc({ repSlotName = slotName, repItem = item }), SCORE_KEYS) }
			end
			local plainStats = pick(calcFunc({ repSlotName = slotName, repItem = plain }), SCORE_KEYS)
			local function sorted(list)
				table.sort(list, function(a, b) return a.modId < b.modId end)
				return array(list)
			end
			results[#results + 1] = {
				slot = slot.label or slotName,
				slotName = slotName,
				flask = current.name,
				active = slot.active and true or false,
				plain = plainStats,
				prefixes = sorted(options.Prefix),
				suffixes = sorted(options.Suffix),
			}
		end
	end
	table.sort(results, function(a, b) return a.slotName < b.slotName end)
	return results
end

--- Tries each named unique (PoB's unique database; names as the market lists
--- them) in every slot it fits, and ranks flask mods, in `mode`.
function api.upgrades(xmlText, mode, uniqueNames)
	if xmlText ~= loadedXml then load(xmlText) end
	local uniques = loadUniques()
	return inMode(mode, function()
		local itemsTab = build.itemsTab
		itemsTab:UpdateSockets()
		local calcFunc, calcBase = build.calcsTab:GetMiscCalculator()
		local slots = activeSlots()
		local current = array({})
		for slotName, slot in pairs(slots) do
			local item = itemsTab.items[slot.selItemId]
			current[#current + 1] = { slot = slot.label or slotName, slotName = slotName,
				item = item and item.name or nil, rarity = item and item.rarity or nil, links = linkCount(item) }
		end
		table.sort(current, function(a, b) return a.slotName < b.slotName end)

		local trials, missing = array({}), array({})
		local seen = {}
		if uniqueNames and uniqueNames[1] == "*" then
			-- Every unique PoB knows (dev tool: `--upgrades` in examples/stats.rs).
			uniqueNames = {}
			for name in pairs(uniques) do uniqueNames[#uniqueNames + 1] = name end
			table.sort(uniqueNames)
		end
		for _, name in ipairs(uniqueNames or {}) do
			if not uniques[name] then missing[#missing + 1] = name end
			for _, item in ipairs(not seen[name] and uniques[name] or {}) do
				seen[name] = true
				for slotName, slot in pairs(triable(item) and slots or {}) do
					local inSlot = itemsTab.items[slot.selItemId]
					-- A cluster or timeless jewel in the socket shapes the tree around it; keep it.
					if itemsTab:IsItemValidForSlot(item, slotName) and not (inSlot and inSlot.name == item.name)
						and not (inSlot and not triable(inSlot)) then
						trials[#trials + 1] = {
							name = item.title or item.name,
							base = item.baseName,
							slot = slot.label or slotName,
							slotName = slotName,
							replaces = inSlot and inSlot.name or nil,
							level = item.requirements and item.requirements.level or 0,
							stats = pick(calcFunc({ repSlotName = slotName, repItem = item }), ITEM_KEYS),
						}
					end
				end
			end
		end
		table.sort(trials, function(a, b) return a.name < b.name or (a.name == b.name and a.slotName < b.slotName) end)
		return {
			mode = mode or "configured",
			level = build.characterLevel,
			before = pick(calcBase, ITEM_KEYS),
			slots = current,
			uniques = trials,
			missing = missing,
			flasks = rankFlasks(calcFunc, slots),
		}
	end)
end

--- Budget upgrade sets (design doc §3.21): the build in `mode` with each set
--- of uniques worn together: `sets` is a list of { { name, base, slotName }, ... }.
--- A set that can't be worn as listed (e.g. a shield next to a two-handed
--- weapon it brings) has no `stats`. `removed` lists the slots a set empties.
function api.itemSets(xmlText, mode, sets)
	if xmlText ~= loadedXml then load(xmlText) end
	local uniques = loadUniques()
	local function find(piece)
		for _, item in ipairs(uniques[piece.name] or {}) do
			if item.baseName == piece.base then return item end
		end
	end
	return inMode(mode, function()
		local itemsTab = build.itemsTab
		itemsTab:UpdateSockets()
		local calcFunc = build.calcsTab:GetMiscCalculator()
		local worn = {} -- slot -> the item id it really holds
		local added = {}

		-- PoB's calculator reads the slot; its slot rules read the item set.
		local function hold(slot, id)
			if worn[slot] == nil then worn[slot] = slot.selItemId end
			slot.selItemId = id
			if not slot.nodeId then itemsTab.activeItemSet[slot.slotName].selItemId = id end
		end
		local function restore()
			for slot, id in pairs(worn) do hold(slot, id) end
			for id in pairs(added) do itemsTab.items[id] = nil end
			worn, added = {}, {}
		end

		local function trySet(set)
			local removed = array({})
			local pieces = {}
			for i, piece in ipairs(set) do
				local slot, item = itemsTab.slots[piece.slotName], find(piece)
				if not slot or not item then return { removed = removed } end
				pieces[i] = { slot = slot, item = item }
				-- Ids PoB never gives out.
				itemsTab.items[-i] = item
				added[-i] = true
				hold(slot, -i)
			end
			-- The off hand comes off when the new main hand doesn't allow it.
			local filled = {}
			for _, p in ipairs(pieces) do filled[p.slot] = true end
			for _, suffix in ipairs({ "", " Swap" }) do
				local main, off = itemsTab.slots["Weapon 1" .. suffix], itemsTab.slots["Weapon 2" .. suffix]
				local offItem = off and itemsTab.items[off.selItemId]
				if main and filled[main] and offItem and not filled[off]
					and not itemsTab:IsItemValidForSlot(offItem, off.slotName) then
					hold(off, 0)
					removed[#removed + 1] = off.label or off.slotName
				end
			end
			local active = activeSlots()
			for _, p in ipairs(pieces) do
				if not active[p.slot.slotName] or not itemsTab:IsItemValidForSlot(p.item, p.slot.slotName) then
					return { removed = removed }
				end
			end
			return { stats = pick(calcFunc({}), ITEM_KEYS), removed = removed }
		end

		local results = array({})
		for i, set in ipairs(sets) do
			local ok, result = pcall(trySet, set)
			restore()
			if not ok then error(result, 0) end
			results[i] = result
		end
		return results
	end)
end

--- PoB's weighted trade search for a rare in `slotName` (its "Trader"): every
--- mod weighted by what it adds to `weights` ({ stat, weightMult } over PoB's
--- output), in `mode`. Returns the trade site query as JSON.
function api.rareSearch(xmlText, mode, slotName, weights)
	if xmlText ~= loadedXml then load(xmlText) end
	return inMode(mode, function()
		local slot = build.itemsTab.slots[slotName]
		if not slot then error("No slot called " .. tostring(slotName), 0) end
		local generator = new("TradeQueryGenerator"):TradeQueryGenerator({ itemsTab = build.itemsTab })
		generator.tradeTypeIndex = 2 -- instant buyout and in person
		local query, failure
		-- PoB >= 2.68 passes the bare query as a table; wrap it with the sort
		-- order as PoB does for the trade site ({ query, sort }), weighted group
		-- first. Older versions passed that JSON text already.
		generator.requesterCallback = function(_, q, errMsg)
			if type(q) == "table" and not q.query then
				for i, group in ipairs(q.stats or {}) do
					if group.type == "weight" then
						q.stats[1], q.stats[i] = q.stats[i], q.stats[1]
						break
					end
				end
				q = { query = q, sort = { ["statgroup.0"] = "desc" } }
			end
			query, failure = type(q) == "table" and require("dkjson").encode(q) or q, errMsg
		end
		local current = build.itemsTab.items[slot.selItemId]
		local statWeights = {}
		for i, w in ipairs(weights) do statWeights[i] = { stat = w.stat, weightMult = w.weightMult } end
		generator:StartQuery(slot, {
			statWeights = statWeights,
			influence1 = 1,
			influence2 = 1,
			jewelType = current and current.base and current.base.subType == "Abyss" and "Abyss" or "Base",
			includeCorrupted = false,
			includeMirrored = false,
			maxLevel = build.characterLevel,
		})
		local guard = 0
		while generator.calcContext.co and guard < 100000 do
			generator:OnFrame()
			guard = guard + 1
		end
		if failure then error(failure, 0) end
		if not query then error("Path of Building could not make a trade search for " .. slotName, 0) end
		return { slot = slot.label or slotName, query = query }
	end)
end

-- Compare (design doc §3.0, §3.12 items 10–12, 16): the build against a
-- target build (a guide, a ladder character), piece by piece.

--- Stats kept for each item swap: what the app ranks and checks for drawbacks.
local SWAP_KEYS = { "CombinedDPS", "TotalEHP", "Life", "EnergyShield", "Mana",
	"FireResist", "ColdResist", "LightningResist", "ChaosResist",
	"PhysicalMaximumHitTaken", "FireMaximumHitTaken", "ColdMaximumHitTaken", "LightningMaximumHitTaken",
	"ChaosMaximumHitTaken", "Str", "Dex", "Int", "ReqStr", "ReqDex", "ReqInt", "LifeRegenRecovery" }

--- The main skill, the part of it calculated ("No Flask", "Life"…) and that part's number.
local function skillInfo()
	local ok, info = pcall(function()
		local skill = build.calcsTab.mainEnv.player.mainSkill
		return {
			name = skill.activeEffect.grantedEffect.name,
			part = skill.skillPartName,
			partIndex = skill.activeEffect.srcInstance and skill.activeEffect.srcInstance.skillPart,
		}
	end)
	return ok and info or {}
end

--- Calculates the loaded build's main skill in another part, as PoB's skill part
--- dropdown does. The loaded build no longer matches its XML afterwards.
local function setSkillPart(part)
	-- A missing part comes from Rust as JSON null (a light userdata, which is truthy).
	if type(part) ~= "number" then return end
	local ok, src = pcall(function() return build.calcsTab.mainEnv.player.mainSkill.activeEffect.srcInstance end)
	if ok and src and src.skillPart ~= part then
		src.skillPart = part
		loadedXml = nil
		recalc()
	end
end

--- The items in the loaded build's active gear slots, by PoB slot name. Jewel
--- sockets are left out: they belong to the tree, and the app swaps them with it.
local function heldItems()
	local out = {}
	for slotName, slot in pairs(activeSlots()) do
		local item = build.itemsTab.items[slot.selItemId]
		if item and not slot.nodeId and not slotName:find("Abyssal") then
			out[slotName] = { slot = slot.label or slotName, name = item.name, rarity = item.rarity, raw = item:BuildRaw() }
		end
	end
	return out
end

--- The loaded build's config options that are set, by var: PoB's label and the value as shown.
local function configValues()
	local out = {}
	for var, value in pairs(build.configTab.input) do
		local opt = findOption(var)
		if opt and opt.label then
			out[var] = { label = optionLabel(opt), value = opt.list and listLabel(opt, value) or tostring(value) }
		end
	end
	return out
end

--- The loaded build's stats with each of `items` (slot name → held item) in that slot.
local function trySlots(items)
	build.itemsTab:UpdateSockets()
	local calcFunc = build.calcsTab:GetMiscCalculator()
	local slots = activeSlots()
	local out = {}
	for slotName, held in pairs(items) do
		if slots[slotName] then
			local item = new("Item"):Item(held.raw)
			if item.base and build.itemsTab:IsItemValidForSlot(item, slotName) then
				out[slotName] = pick(calcFunc({ repSlotName = slotName, repItem = item }), SWAP_KEYS)
			end
		end
	end
	return out
end

--- PoB's numbers for build XML in `mode`, with the main skill in part `skillPart` if given.
function api.calculate(xmlText, mode, skillPart)
	if xmlText ~= loadedXml then load(xmlText) end
	setSkillPart(skillPart)
	return inMode(mode, function()
		local stats = numericStats(build.calcsTab.mainOutput)
		stats.MinionMissing = minionMissing()
		return { stats = stats, skill = skillInfo() }
	end)
end

--- My build against a target build in `mode` (the target's main skill in part
--- `targetSkillPart` if given, to compare like with like): both builds' numbers,
--- each slot's items swapped both ways (the target's item in my build, mine in
--- the target), and the config options that differ.
function api.compare(myXml, targetXml, mode, targetSkillPart)
	local function loadTarget()
		load(targetXml)
		setSkillPart(targetSkillPart)
	end
	loadTarget()
	local target = inMode(mode, function()
		return { stats = numericStats(build.calcsTab.mainOutput), skill = skillInfo(), items = heldItems(), config = configValues() }
	end)
	load(myXml)
	local mine = inMode(mode, function()
		return {
			stats = numericStats(build.calcsTab.mainOutput),
			skill = skillInfo(),
			items = heldItems(),
			config = configValues(),
			withTheirs = trySlots(target.items),
		}
	end)
	loadTarget()
	local withMine = inMode(mode, function() return trySlots(mine.items) end)

	local slots = array({})
	local names = {}
	for name in pairs(target.items) do names[#names + 1] = name end
	for name in pairs(mine.items) do
		if not target.items[name] then names[#names + 1] = name end
	end
	table.sort(names)
	for _, name in ipairs(names) do
		local m, t = mine.items[name], target.items[name]
		slots[#slots + 1] = {
			slot = (t or m).slot,
			mine = m and { name = m.name, rarity = m.rarity, raw = m.raw } or nil,
			target = t and { name = t.name, rarity = t.rarity, raw = t.raw } or nil,
			intoMine = mine.withTheirs[name],
			intoTarget = withMine[name],
		}
	end

	local config = array({})
	local vars = {}
	for var in pairs(mine.config) do vars[var] = true end
	for var in pairs(target.config) do vars[var] = true end
	local sorted = {}
	for var in pairs(vars) do sorted[#sorted + 1] = var end
	table.sort(sorted)
	for _, var in ipairs(sorted) do
		local m, t = mine.config[var], target.config[var]
		if not (m and t and m.value == t.value) then
			config[#config + 1] = { var = var, label = (m or t).label, mine = m and m.value or nil, target = t and t.value or nil }
		end
	end

	return {
		mode = mode,
		mine = { stats = mine.stats, skill = mine.skill },
		target = { stats = target.stats, skill = target.skill },
		slots = slots,
		config = config,
	}
end

-- Build audit (design doc §3.12 items 13, 15, 18, 20): charges, conditions and
-- stances the config sets, what each flask is worth, and PoB's own warnings.

--- Config options the audit tries: charges, buffs and conditions a build often
--- assumes, and the stance.
local AUDIT_VARS = { "usePowerCharges", "useFrenzyCharges", "useEnduranceCharges", "buffOnslaught",
	"buffArcaneSurge", "buffUnholyMight", "buffFortification", "buffTailwind", "buffElusive",
	"conditionKilledRecently", "bloodSandStance" }

--- Utility flask bases tried in each flask slot.
local AUDIT_FLASKS = { "Silver Flask", "Sulphur Flask", "Diamond Flask", "Jade Flask", "Granite Flask",
	"Quartz Flask", "Quicksilver Flask", "Bismuth Flask", "Amethyst Flask", "Ruby Flask", "Sapphire Flask",
	"Topaz Flask", "Basalt Flask", "Aquamarine Flask", "Stibnite Flask", "Gold Flask" }

local AUDIT_KEYS = { "CombinedDPS", "TotalEHP", "Life", "Mana", "ManaUnreserved",
	"PhysicalMaximumHitTaken", "FireMaximumHitTaken", "ColdMaximumHitTaken", "LightningMaximumHitTaken",
	"ChaosMaximumHitTaken" }

local displayStats = LoadModule("Modules/BuildDisplayStats")

local function optionShown(var)
	local ctrl = build.configTab.varControls[var]
	if not ctrl then return false end
	local ok, shown = pcall(function() return ctrl:IsShown() end)
	return not ok or shown
end

--- What the build has that could make a charge or condition true: item and
--- passive lines and enabled gem names (the app matches them by text).
local function buildText()
	local items = array({})
	for slotName, slot in pairs(activeSlots()) do
		local item = build.itemsTab.items[slot.selItemId]
		if item then
			items[#items + 1] = { slot = slot.label or slotName, name = item.name, raw = item:BuildRaw() }
		end
	end
	local nodes = array({})
	for _, node in pairs(build.spec.allocNodes) do
		for _, line in ipairs(node.sd or {}) do nodes[#nodes + 1] = line end
	end
	local gems = array({})
	for _, group in ipairs(build.skillsTab.socketGroupList) do
		if group.enabled ~= false then
			for _, gem in ipairs(group.gemList or {}) do
				local name = gem.grantedEffect and gem.grantedEffect.name or gem.nameSpec
				if name and gem.enabled ~= false then gems[#gems + 1] = name end
			end
		end
	end
	return { items = items, nodes = nodes, gems = gems }
end

--- PoB's own warnings on the main output (e.g. "Poison DPS exceeds in game limit").
local function pobWarnings(output)
	local out = array({})
	for _, stat in ipairs(displayStats) do
		local value = stat.stat and output[stat.stat]
		-- PoB shows a stat (and so its warning) only when its condFunc holds.
		local shown = value ~= nil and (not stat.condFunc or select(2, pcall(stat.condFunc, value, output)) == true)
		if shown and stat.warnFunc then
			local ok, text = pcall(stat.warnFunc, value, output)
			if ok and text then out[#out + 1] = { stat = stat.stat, text = text } end
		end
	end
	return out
end

--- The audit of build XML: each of AUDIT_VARS that applies to the build, with
--- the stats for every value tried; each flask's worth (the build without it)
--- and each utility base tried in its slot; PoB's warnings; the build's text.
-- Sustain (design doc §3.14 items 6–7): a build that burns itself (Righteous
-- Fire and other self-damage PoB counts in TotalBuildDegen) lives on
-- regeneration above the burn; and every build needs mana for its skills.

--- Whether PoB's modifier parser understands a line (unknown lines count as nothing).
local function parsesAsMod(line)
	local ok, mods, extra = pcall(modLib.parseMod, line)
	return ok and mods ~= nil and not extra
end

local SUSTAIN_KEYS = { "Life", "LifeRegenRecovery", "TotalBuildDegen", "NetLifeRegen", "FireResist",
	"FireResistOverCap", "Mana", "ManaUnreserved", "ManaRegenRecovery", "ManaCost", "ManaPerSecondCost",
	"LifeCost", "LifePerSecondCost" }

--- The build with modifier lines added as a custom block (removed again), and `fn` on its output.
local function withLines(lines, fn)
	local configSet = build.configTab.configSets[build.configTab.activeConfigSetId]
	configSet.customModsList = configSet.customModsList or {}
	local list = configSet.customModsList
	local block = { title = "POE Cheetah trial", enabled = true, text = table.concat(lines, "\n") }
	table.insert(list, block)
	local ok, result = pcall(function()
		recalc()
		return fn(build.calcsTab.mainOutput)
	end)
	for i = #list, 1, -1 do
		if list[i] == block then table.remove(list, i) end
	end
	recalc()
	if not ok then error(result, 0) end
	return result
end

--- Self-damage and mana numbers, and, for a build that burns itself, the same
--- under what makes the burn bigger or the regeneration smaller: high-tier map
--- mods and curses (PoB's own config options or its parser's modifier lines).
local function sustain(original)
	local base = pick(build.calcsTab.mainOutput, SUSTAIN_KEYS)
	local scenarios = array({})
	if (base.TotalBuildDegen or 0) > 0 then
		local function config(label, changes)
			scenarios[#scenarios + 1] = { label = label,
				stats = withConfig(original, changes, function(out) return pick(out, SUSTAIN_KEYS) end) }
		end
		local function lines(label, mods)
			for _, line in ipairs(mods) do
				if not parsesAsMod(line) then return end
			end
			scenarios[#scenarios + 1] = { label = label, stats = withLines(mods, function(out) return pick(out, SUSTAIN_KEYS) end) }
		end
		lines("Map mod \"of Exposure\" (red maps: −12% to all maximum resistances)", { "-12% to all maximum Resistances" })
		lines("Map mod \"of Smothering\" (red maps: 60% less life recovery rate)", { "60% less Life Recovery Rate" })
		config("Cursed with Elemental Weakness (red map mod, level 15)", { playerCursedWithElementalWeakness = 15 })
		config("Cursed with Flammability (level 15)", { playerCursedWithFlammability = 15 })
		if original.useEnduranceCharges then
			config("No endurance charges", { useEnduranceCharges = false })
		end
		withConfig(original, {}, function() end)
	end
	return { base = base, scenarios = scenarios }
end

-- Skills (design doc §3.14 items 4–5): every skill group's own DPS, so the
-- player can choose the main skill (e.g. an auto-cast Fireball on
-- Spellslinger while Righteous Fire was saved as main).

--- Each enabled skill group with an active skill: its main skill and DPS when
--- it is the main group, and whether it counts toward PoB's Full DPS. Groups
--- are identified by slot and gem names (PoB's own list can differ from the
--- XML's order once item- or tree-granted groups are added).
function api.skills(xmlText)
	if xmlText ~= loadedXml then load(xmlText) end
	local saved = build.mainSocketGroup
	local list = array({})
	local ok, err = pcall(function()
		for i, group in ipairs(build.skillsTab.socketGroupList) do
			if group.enabled ~= false and group.displaySkillList and #group.displaySkillList > 0 then
				build.mainSocketGroup = i
				recalc()
				local gems = array({})
				for _, gem in ipairs(group.gemList or {}) do gems[#gems + 1] = gem.nameSpec or "" end
				local info = skillInfo()
				list[#list + 1] = {
					slot = group.slot or "",
					label = group.label or "",
					gems = gems,
					source = group.source,
					name = info and info.name or (gems[1] or ""),
					dps = dpsOf(build.calcsTab.mainOutput),
					fullDps = group.includeInFullDPS == true,
					main = i == saved,
				}
			end
		end
	end)
	build.mainSocketGroup = saved
	recalc()
	if not ok then error(err, 0) end
	return { skills = list, fullDps = build.calcsTab.mainOutput.FullDPS or 0 }
end

function api.audit(xmlText)
	if xmlText ~= loadedXml then load(xmlText) end
	return inMode("configured", function(original)
		local base = pick(build.calcsTab.mainOutput, AUDIT_KEYS)
		local warnings = pobWarnings(build.calcsTab.mainOutput)
		local options = array({})
		for _, var in ipairs(AUDIT_VARS) do
			local opt = findOption(var)
			if opt and optionShown(var) then
				local current = original[var]
				-- An unset list option is PoB's default entry (e.g. Blood Stance).
				if current == nil and opt.type == "list" and opt.list then current = opt.list[opt.defaultIndex or 1].val end
				local tries = array({})
				if opt.type == "check" then
					local flipped = not current
					tries[1] = { value = tostring(flipped), stats = withConfig(original, { [var] = flipped or false },
						function(out) return pick(out, AUDIT_KEYS) end) }
				elseif opt.type == "list" then
					for _, entry in ipairs(opt.list or {}) do
						if entry.val ~= current then
							tries[#tries + 1] = { value = entry.label, stats = withConfig(original, { [var] = entry.val },
								function(out) return pick(out, AUDIT_KEYS) end) }
						end
					end
				end
				options[#options + 1] = {
					var = var,
					label = optionLabel(opt),
					kind = opt.type,
					current = opt.type == "list" and listLabel(opt, current) or tostring(current == true),
					tries = tries,
				}
			end
		end
		withConfig(original, {}, function() end)

		build.itemsTab:UpdateSockets()
		local calcFunc = build.calcsTab:GetMiscCalculator()
		local flasks = array({})
		for slotName, slot in pairs(activeSlots()) do
			local item = build.itemsTab.items[slot.selItemId]
			if slotName:match("^Flask") and item and item.type == "Flask" then
				local alternatives = array({})
				if slot.active then
					for _, baseName in ipairs(AUDIT_FLASKS) do
						local alt = new("Item"):Item("Rarity: NORMAL\n" .. baseName .. "\nQuality: 20")
						if alt.base then
							alternatives[#alternatives + 1] = { base = baseName,
								stats = pick(calcFunc({ repSlotName = slotName, repItem = alt }), AUDIT_KEYS) }
						end
					end
				end
				flasks[#flasks + 1] = {
					slot = slot.label or slotName,
					name = item.name,
					base = item.baseName,
					kind = item.base and item.base.subType or "",
					active = slot.active and true or false,
					raw = item:BuildRaw(),
					without = slot.active and pick(calcFunc({ toggleFlask = item }), AUDIT_KEYS) or nil,
					alternatives = alternatives,
				}
			end
		end
		table.sort(flasks, function(a, b) return a.slot < b.slot end)

		return {
			before = base,
			skill = skillInfo(),
			options = options,
			flasks = flasks,
			warnings = warnings,
			dotCap = data.misc.DotDpsCap,
			text = buildText(),
			sustain = sustain(original),
		}
	end)
end

-- League effects as modifier lines (design doc §3.13): 3.30's Wickerman body
-- parts are items whose lines apply to the character. PoB's config takes
-- custom modifier lines, so they can be calculated before PoB knows them.


--- The build in `mode` with each set of modifier lines added (as a custom
--- modifier block, removed again afterwards), and the lines PoB's parser
--- doesn't understand.
function api.modSets(xmlText, mode, sets)
	if xmlText ~= loadedXml then load(xmlText) end
	return inMode(mode, function()
		local configTab = build.configTab
		local configSet = configTab.configSets[configTab.activeConfigSetId]
		configSet.customModsList = configSet.customModsList or {}
		local list = configSet.customModsList
		local before = pick(build.calcsTab.mainOutput, SWAP_KEYS)
		local results = array({})
		for _, lines in ipairs(sets) do
			local block = { title = "POE Cheetah trial", enabled = true, text = table.concat(lines, "\n") }
			table.insert(list, block)
			local ok, stats = pcall(function()
				recalc()
				return pick(build.calcsTab.mainOutput, SWAP_KEYS)
			end)
			for i = #list, 1, -1 do
				if list[i] == block then table.remove(list, i) end
			end
			if not ok then error(stats, 0) end
			local unparsed = array({})
			for _, line in ipairs(lines) do
				if not parsesAsMod(line) then unparsed[#unparsed + 1] = line end
			end
			results[#results + 1] = { stats = stats, unparsed = unparsed }
		end
		recalc()
		return { before = before, results = results }
	end)
end

-- Mercenary (3.30, design doc §3.13 / §3.6): PoB has no mercenary actor, but
-- it builds each Link skill's buff (what the linked ally gets) and knows the
-- player's light radius, which Luminary's Golden Glory turns into link buff
-- effect on the mercenary. The app does the rest from GGG's stated rules.

--- Each Link skill's buff as PoB builds it (modifier name, type, value, and
--- the player stat a value is a percentage of), its buff effect bonuses, the
--- player's life and light radius, and the passive and item lines that
--- mention a mercenary or link skills.
function api.mercenary(xmlText)
	if xmlText ~= loadedXml then load(xmlText) end
	local env = build.calcsTab.mainEnv
	local out = build.calcsTab.mainOutput
	local links = array({})
	for _, skill in ipairs(env.player.activeSkillList or {}) do
		for _, buff in ipairs(skill.buffList or {}) do
			if buff.type == "Link" then
				local mods = array({})
				for _, mod in ipairs(buff.modList or {}) do
					local percentOf
					for _, tag in ipairs(mod) do
						if tag.type == "PercentStat" then percentOf = tag.stat end
					end
					if type(mod.value) == "number" then
						mods[#mods + 1] = { name = mod.name, type = mod.type, value = mod.value, percentOf = percentOf }
					end
				end
				local effect = skill.activeEffect or {}
				links[#links + 1] = {
					name = buff.name,
					level = effect.level,
					quality = effect.quality,
					inc = skill.skillModList:Sum("INC", skill.skillCfg, "LinkEffect", "BuffEffect"),
					more = skill.skillModList:More(skill.skillCfg, "LinkEffect", "BuffEffect"),
					mods = mods,
				}
			end
		end
	end
	local text = buildText()
	local function mentions(line) return line:match("[Mm]ercenar") or line:match("Link Skill") end
	local nodes, items = array({}), array({})
	for _, line in ipairs(text.nodes) do
		if mentions(line) then nodes[#nodes + 1] = { line = line, parsed = parsesAsMod(line) } end
	end
	for _, item in ipairs(text.items) do
		for line in item.raw:gmatch("[^\n]+") do
			if mentions(line) then items[#items + 1] = { slot = item.slot, line = line, parsed = parsesAsMod(line) } end
		end
	end
	return {
		life = out.Life or 0,
		lightRadiusInc = out.LightRadiusInc or 0,
		links = links,
		nodes = nodes,
		items = items,
	}
end

-- Trials (3.30 Fates, design doc §3.13): the build against a changed enemy
-- or with conditions on the player: config options, modifier lines and an
-- enemy resistance raised by some amount (a Fate's "+75% Fire Resistance").

local TRIAL_KEYS = { "CombinedDPS", "TotalEHP", "Life", "EnergyShield", "PhysicalMaximumHitTaken",
	"FireMaximumHitTaken", "ColdMaximumHitTaken", "LightningMaximumHitTaken", "ChaosMaximumHitTaken",
	"FireResist", "ColdResist", "LightningResist", "ChaosResist", "LifeRegenRecovery", "TotalBuildDegen",
	"BleedAvoidChance", "PoisonAvoidChance", "ImpaleAvoidChance", "BlindAvoidChance", "BrittleAvoidChance",
	"ShockAvoidChance", "CurseAvoidChance", "CurseEffectOnSelf" }

--- A number config option as the calculation uses it: the input, else the
--- placeholder PoB set for it (boss presets set enemy resistances that way).
local function configNumber(var)
	local configTab = build.configTab
	local configSet = configTab.configSets[configTab.activeConfigSetId]
	return tonumber(configTab.input[var]) or tonumber(configSet and configSet.placeholder[var]) or 0
end

local function merged(...)
	local out = {}
	for _, t in ipairs({ ... }) do
		for k, v in pairs(t or {}) do out[k] = v end
	end
	return out
end

--- The build in `mode` with `shared` config changes (e.g. the enemy is a map
--- boss), then each trial on top: { config = {var = value}, lines = {...},
--- enemyResist = { Fire = 75 } }. Returns the shared baseline and each trial's
--- stats, with the lines PoB's parser doesn't understand.
function api.trials(xmlText, mode, shared, trials)
	if xmlText ~= loadedXml then load(xmlText) end
	return inMode("configured", function(original)
		local base = merged(modeChanges(original, mode), shared)
		local before = withConfig(original, base, function(out) return pick(out, TRIAL_KEYS) end)
		local results = array({})
		for _, trial in ipairs(trials) do
			local changes = merged(base, trial.config)
			for element, add in pairs(trial.enemyResist or {}) do
				-- Raise the enemy's own resistance (the config value or the boss
				-- preset's placeholder), not its total: the total already has the
				-- build's curses and exposure, which PoB would apply a second time.
				local var = "enemy" .. element .. "Resist"
				changes[var] = configNumber(var) + add
			end
			local lines = trial.lines or {}
			local unparsed = array({})
			for _, line in ipairs(lines) do
				if not parsesAsMod(line) then unparsed[#unparsed + 1] = line end
			end
			local stats = withConfig(original, changes, function(out)
				if #lines == 0 then return pick(out, TRIAL_KEYS) end
				return withLines(lines, function(o) return pick(o, TRIAL_KEYS) end)
			end)
			results[#results + 1] = { stats = stats, unparsed = unparsed }
		end
		withConfig(original, {}, function() end)
		return { before = before, results = results }
	end)
end


-- Endgame readiness (design doc §3.15): the build against maps and bosses,
-- in conservative mode, with PoB's own boss skill presets and map mods.

local READY_KEYS = { "CombinedDPS", "TotalDPS", "TotalDot", "AverageHit", "Duration", "Life", "EnergyShield",
	"TotalEHP", "PhysicalMaximumHitTaken", "FireMaximumHitTaken", "ColdMaximumHitTaken",
	"LightningMaximumHitTaken", "ChaosMaximumHitTaken", "LifeRegenRecovery", "TotalBuildDegen",
	"NetLifeRegen", "LifePerSecondCost", "totalTakenHit", "NumberOfDamagingHits" }

-- Map mods PoB lists but doesn't calculate (their effect is blank in ModMap.lua).
local MAP_NOT_MODELLED = { Punishing = true, Mirrored = true, ["of Balance"] = true }

--- A map mod line with its numbers replaced, so "Players have -12% to all
--- maximum Resistances" matches PoB's "Players have minus (%d to %d)%% to all
--- maximum Resistances".
local function mapLineKey(line)
	line = line:lower():gsub("%%%%", "%%")
	line = line:gsub("%(%%d to %%d%)", "#"):gsub("%%d", "#")
	line = line:gsub("%([%d%.]+%-[%d%.]+%)", "#"):gsub("[%+%-]?[%d%.]+", "#")
	line = line:gsub("minus #", "#"):gsub("[%+%-]#", "#"):gsub("%s+", " ")
	return (line:gsub("^%s+", ""):gsub("%s+$", ""))
end

local function mapAffixIndex()
	local slotOf = {}
	for _, entry in ipairs(data.mapMods.Prefix) do slotOf[entry.val] = "Prefix" end
	for _, entry in ipairs(data.mapMods.Suffix) do slotOf[entry.val] = "Suffix" end
	local index = {}
	for key, affix in pairs(data.mapMods.AffixData) do
		if affix.tooltipLines and affix.tooltipLines[1] then
			index[mapLineKey(affix.tooltipLines[1])] = { key = key, slot = slotOf[key] }
		end
	end
	return index
end

-- Map curses ("Players are Cursed with Elemental Weakness"): PoB's config sets
-- their level; maps apply level 10 in mid tiers and 15 in high tiers.
local MAP_CURSES = { ["elemental weakness"] = "ElementalWeakness", enfeeble = "Enfeeble",
	["temporal chains"] = "TemporalChains", vulnerability = "Vulnerability", flammability = "Flammability",
	frostbite = "Frostbite", conductivity = "Conductivity", despair = "Despair", punishment = "Punishment" }

--- Reads a copied map (Ctrl+C in game): its tier, the mods PoB knows (a
--- curse on players as `curse`), and the other mod lines. The first section
--- (class, rarity, name, base) and the "Travel to this Map" help are skipped.
local function readMap(text)
	local tier, mods, unmatched = nil, array({}), array({})
	local index = mapAffixIndex()
	local seen, section = {}, 1
	for raw in (text or ""):gmatch("[^\r\n]+") do
		local line = raw:gsub("%s*%(%a+%)%s*$", ""):gsub("^%s+", ""):gsub("%s+$", "")
		if line:match("^%-%-%-") then
			section = section + 1
		elseif section > 1 then
			local t = line:match("^Map Tier:%s*(%d+)")
			if t then tier = tonumber(t) end
			local hit = index[mapLineKey(line)]
			local curse = line:match("^Players are Cursed with (.+)$")
			curse = curse and MAP_CURSES[curse:lower()]
			if hit and not seen[hit.key] then
				seen[hit.key] = true
				mods[#mods + 1] = { line = line, key = hit.key, slot = hit.slot,
					modelled = hit.slot ~= nil and not MAP_NOT_MODELLED[hit.key] }
			elseif curse then
				mods[#mods + 1] = { line = line, key = "Cursed with " .. line:match("Cursed with (.+)$"), curse = curse, modelled = true }
			elseif not line:match(":") and line:match("%a") and not line:match("Map Device") and not line:match("^Travel to") then
				unmatched[#unmatched + 1] = line
			end
		end
	end
	return tier, mods, unmatched
end

local function mapTierValue(tier)
	if tier == nil or tier >= 11 then return "HIGH" elseif tier >= 6 then return "MED" end
	return "LOW"
end

--- Config changes that put `mods` (from readMap) on the map, at most four
--- prefixes and four suffixes, as PoB's config allows.
local function mapChanges(mods, tier)
	local changes, used = { multiplierMapModTier = mapTierValue(tier) }, { Prefix = 0, Suffix = 0 }
	for _, mod in ipairs(mods) do
		if mod.curse then
			changes["playerCursedWith" .. mod.curse] = (tier or 16) >= 11 and 15 or 10
		elseif mod.modelled and used[mod.slot] < 4 then
			used[mod.slot] = used[mod.slot] + 1
			changes["Map" .. mod.slot .. used[mod.slot]] = mod.key
		end
	end
	return changes
end

--- Runs `fn` after a calculation with config `changes`; the map tier list is
--- read from its control, so it is set there too. PoB applies boss skill
--- presets as placeholders during the calculation, so it calculates twice.
local READY_LISTS = { enemyIsBoss = "Pinnacle", multiplierMapModTier = "HIGH", presetBossSkills = "None" }

local function syncLists(values)
	local controls = build.configTab.varControls or {}
	for var, default in pairs(READY_LISTS) do
		if controls[var] then controls[var]:SelByValue(values[var] or default, "val") end
	end
end

local function readyRun(original, changes, fn)
	syncLists(merged(original, changes))
	return withConfig(original, changes, function()
		recalc()
		return fn(build.calcsTab.mainOutput)
	end)
end

--- Readiness for build XML: mapping and boss DPS, PoB's boss skills at
--- pinnacle and uber strength, red map mods one by one (and two recovery
--- mods together, as juiced maps roll), and an optional copied map.
function api.readiness(xmlText, mapText)
	if xmlText ~= loadedXml then load(xmlText) end
	return inMode("configured", function(original)
		local cons = conservativeChanges(original)
		local stats = function(out) return pick(out, READY_KEYS) end
		local mapping = readyRun(original, merged(cons, { enemyIsBoss = "None" }), stats)
		local pinnacle = readyRun(original, merged(cons, { enemyIsBoss = "Pinnacle" }), stats)
		local uber = readyRun(original, merged(cons, { enemyIsBoss = "Uber" }), stats)

		local bossSkills = array({})
		for _, entry in ipairs(data.bossSkillsList) do
			local skill = data.bossSkills[entry.val]
			if skill then
				local row = { name = entry.val, damageType = skill.DamageType }
				for _, level in ipairs({ "Pinnacle", "Uber" }) do
					row[level:lower()] = readyRun(original, merged(cons, { enemyIsBoss = level, presetBossSkills = entry.val }),
						function(out) return pick(out, { "totalTakenHit", "NumberOfDamagingHits", "Life", "EnergyShield" }) end)
				end
				bossSkills[#bossSkills + 1] = row
			end
		end

		local mapMods = array({})
		for _, key in ipairs({ "of Smothering", "of Exposure", "of Stasis", "of Rust", "Savage", "Burning",
			"Freezing", "Shocking", "Profane" }) do
			local slot = "Suffix"
			for _, entry in ipairs(data.mapMods.Prefix) do if entry.val == key then slot = "Prefix" end end
			mapMods[#mapMods + 1] = { key = key, slot = slot,
				stats = readyRun(original, merged(cons, { enemyIsBoss = "None", multiplierMapModTier = "HIGH", ["Map" .. slot .. "1"] = key }), stats) }
		end
		local juiced = readyRun(original, merged(cons, { enemyIsBoss = "None", multiplierMapModTier = "HIGH",
			MapSuffix1 = "of Smothering", MapSuffix2 = "of Exposure" }), stats)

		local map = nil
		if mapText and mapText ~= "" then
			local tier, mods, unmatched = readMap(mapText)
			local each = array({})
			for _, mod in ipairs(mods) do
				if mod.modelled then
					each[#each + 1] = { key = mod.key, line = mod.line,
						stats = readyRun(original, merged(cons, { enemyIsBoss = "None" }, mapChanges({ mod }, tier)), stats) }
				end
			end
			map = { tier = tier, mods = mods, unmatched = unmatched, each = each,
				all = readyRun(original, merged(cons, { enemyIsBoss = "None" }, mapChanges(mods, tier)), stats),
				base = mapping }
		end
		readyRun(original, {}, function() end)
		return { mapping = mapping, pinnacle = pinnacle, uber = uber, bossSkills = bossSkills,
			mapMods = mapMods, juiced = juiced, map = map }
	end)
end

--- Every red map mod PoB calculates and each map curse, one at a time on the
--- build in conservative mode, for the map search text (design doc §3.17):
--- the lines each one has on a map (PoB's `%d` placeholders kept) and the
--- build's stats with it.
function api.mapMods(xmlText)
	if xmlText ~= loadedXml then load(xmlText) end
	return inMode("configured", function(original)
		local cons = merged(conservativeChanges(original), { enemyIsBoss = "None" })
		local stats = function(out) return pick(out, READY_KEYS) end
		local base = readyRun(original, cons, stats)
		local mods = array({})
		for _, slot in ipairs({ "Prefix", "Suffix" }) do
			for _, entry in ipairs(data.mapMods[slot]) do
				local affix = data.mapMods.AffixData[entry.val]
				if affix and affix.tooltipLines and not MAP_NOT_MODELLED[entry.val] then
					local mod = { key = entry.val, slot = slot, modelled = true }
					mods[#mods + 1] = { key = entry.val, lines = array({ unpack(affix.tooltipLines) }),
						stats = readyRun(original, merged(cons, mapChanges({ mod }, 16)), stats) }
				end
			end
		end
		for _, name in ipairs({ "Elemental Weakness", "Enfeeble", "Temporal Chains", "Vulnerability" }) do
			local mod = { curse = MAP_CURSES[name:lower()] }
			mods[#mods + 1] = { key = "Cursed with " .. name, lines = array({ "Players are Cursed with " .. name }),
				stats = readyRun(original, merged(cons, mapChanges({ mod }, 16)), stats) }
		end
		readyRun(original, {}, function() end)
		return { base = base, mods = mods }
	end)
end


-- Build cleanup (design doc §3.1 dead passives, §3.9 dead supports and
-- cross-skill effects, §3.14 item 8 mana for every skill).

local CLEAN_KEYS = { "CombinedDPS", "Duration", "AreaOfEffectRadius", "TotalEHP", "Life", "EnergyShield", "PhysicalMaximumHitTaken",
	"FireMaximumHitTaken", "ColdMaximumHitTaken", "LightningMaximumHitTaken", "ChaosMaximumHitTaken",
	"NetLifeRegen", "LifeRegenRecovery", "TotalBuildDegen", "Mana", "ManaUnreserved", "ManaRegenRecovery",
	"LifeCost", "ManaCost", "LifePerSecondCost", "ManaPerSecondCost", "Str", "Dex", "Int", "ReqStr", "ReqDex", "ReqInt" }

--- Lines on equipped items (implicit, explicit, enchant) and allocated passives.
local function buildLines()
	local lines = array({})
	for _, slot in pairs(build.itemsTab.slots) do
		local item = slot.selItemId and slot.selItemId ~= 0 and not slot.inactive and build.itemsTab.items[slot.selItemId]
		if item and not (slot.slotName or ""):match("Swap") then
			for _, list in ipairs({ item.implicitModLines or {}, item.explicitModLines or {}, item.enchantModLines or {} }) do
				for _, mod in ipairs(list) do lines[#lines + 1] = mod.line end
			end
		end
	end
	for _, node in pairs(build.spec.allocNodes) do
		for _, line in ipairs(node.sd or {}) do lines[#lines + 1] = line end
	end
	return lines
end

--- Each skill in each enabled group, calculated as the main skill: damage, how
--- it hits, crits and ignites, and what it costs; then restores the main skill.
local function skillFacts()
	local saved = build.mainSocketGroup
	local groups = array({})
	for i, group in ipairs(build.skillsTab.socketGroupList) do
		if group.enabled ~= false and group.displaySkillList and #group.displaySkillList > 0 then
			local savedActive = group.mainActiveSkill
			build.mainSocketGroup = i
			local skills = array({})
			for j = 1, #group.displaySkillList do
				group.mainActiveSkill = j
				recalc()
				local o = build.calcsTab.mainOutput
				local info = skillInfo()
				skills[#skills + 1] = { name = info.name or "", dps = dpsOf(o), crit = o.CritChance or 0,
					hits = (o.TotalDPS or 0) > 0 or (o.AverageHit or 0) > 0, hitRate = o.HitSpeed or o.Speed or 0,
					fireOnHit = (o.FireMinBase or 0) + (o.FireMaxBase or 0) > 0, igniteChance = o.IgniteChance or 0,
					ignites = (o.IgniteDPS or 0) > 0, manaCost = o.ManaCost or 0, lifeCost = o.LifeCost or 0,
					manaPerSecond = o.ManaPerSecondCost or 0, lifePerSecond = o.LifePerSecondCost or 0 }
			end
			group.mainActiveSkill = savedActive
			local gems = array({})
			for _, gem in ipairs(group.gemList or {}) do
				gems[#gems + 1] = { name = supportName(gem), support = gem.gemData and gem.gemData.grantedEffect
					and gem.gemData.grantedEffect.support or false, enabled = gem.enabled ~= false }
			end
			groups[#groups + 1] = { index = i, slot = group.slot or "", gems = gems, skills = skills, main = i == saved }
		end
	end
	build.mainSocketGroup = saved
	recalc()
	return groups
end

local OWN_KEYS = { "Speed", "ProjectileCount", "AreaOfEffectRadius", "Duration", "ManaCost", "LifeCost" }

--- Each active skill of a group as the main skill: its DPS and the stats a
--- support can change besides damage (speed, projectiles, area, duration,
--- cost). Leaves the group's main skill as it was.
function ownFacts(group, index)
	local savedActive = group.mainActiveSkill
	build.mainSocketGroup = index
	local list = array({})
	for j = 1, #(group.displaySkillList or {}) do
		group.mainActiveSkill = j
		recalc()
		local o = build.calcsTab.mainOutput
		local facts = pick(o, OWN_KEYS)
		facts.dps = dpsOf(o)
		facts.name = skillInfo().name or ""
		list[#list + 1] = facts
	end
	group.mainActiveSkill = savedActive
	return list
end

--- Mana and life each skill reserves (after the last calculation).
local function reservations()
	local list = array({})
	for _, skill in ipairs(build.calcsTab.mainEnv.player.activeSkillList or {}) do
		local data = skill.skillData or {}
		local mana, life = data.ManaReservedBase or 0, data.LifeReservedBase or 0
		if mana > 0 or life > 0 then
			list[#list + 1] = { name = skill.activeEffect.grantedEffect.name, mana = mana, life = life }
		end
	end
	return list
end

--- Cleanup checks for build XML in `mode` (default conservative).
function api.cleanup(xmlText, mode)
	if xmlText ~= loadedXml then load(xmlText) end
	return inMode(mode or "conservative", function(original)
		recalc()
		local base = pick(build.calcsTab.mainOutput, CLEAN_KEYS)

		-- Passives: each allocated notable, keystone and small node with the
		-- nodes that would drop with it (PoB's `depends`), removed together.
		local calcFunc = build.calcsTab:GetMiscCalculator()
		local passives = array({})
		for _, node in pairs(build.spec.allocNodes) do
			local kind = node.type
			if (kind == "Notable" or kind == "Keystone" or kind == "Normal") and not node.ascendancyName
				and not node.isJewelSocket and node.depends and #node.depends <= 8 then
				local remove, dropped, masteries = {}, array({}), array({})
				for _, dep in ipairs(node.depends) do
					if dep.type == "Socket" or dep.isJewelSocket then remove = nil break end
					remove[dep] = true
					dropped[#dropped + 1] = dep.dn or dep.name or ""
					if dep.type == "Mastery" then
						for _, line in ipairs(dep.sd or {}) do masteries[#masteries + 1] = line end
					end
				end
				if remove then
					local ok, out = pcall(calcFunc, { removeNodes = remove })
					if ok then
						passives[#passives + 1] = { id = node.id, name = node.dn or node.name or "", kind = kind,
							lines = nodeLines(node), dropped = dropped, masteries = masteries, points = #dropped,
							stats = pick(out, CLEAN_KEYS) }
					end
				end
			end
		end

		-- Skills: facts per skill, then each support gem disabled in turn,
		-- measured on its own skill and on the main skill.
		local groups = skillFacts()
		local supports = array({})
		local saved = build.mainSocketGroup
		for _, g in ipairs(groups) do
			g.own = ownFacts(build.skillsTab.socketGroupList[g.index], g.index)
		end
		build.mainSocketGroup = saved
		recalc()
		for _, g in ipairs(groups) do
			local group = build.skillsTab.socketGroupList[g.index]
			for _, gem in ipairs(group.gemList or {}) do
				if gem.enabled ~= false and gem.gemData and gem.gemData.grantedEffect and gem.gemData.grantedEffect.support then
					gem.enabled = false
					local ok, own, mainWithout = pcall(function()
						local o = ownFacts(group, g.index)
						build.mainSocketGroup = saved
						recalc()
						return o, pick(build.calcsTab.mainOutput, CLEAN_KEYS)
					end)
					gem.enabled = true
					if ok then
						supports[#supports + 1] = { group = g.index, slot = g.slot, name = supportName(gem),
							own = own, mainWithout = mainWithout }
					end
				end
			end
		end
		build.mainSocketGroup = saved
		recalc()
		local reserved = reservations()

		-- Cross-skill effects PoB leaves out of the main skill.
		local cross = array({})
		local main
		for _, g in ipairs(groups) do if g.main then main = g end end
		local mainSkill = main and main.skills[1]
		local lines = buildLines()
		if mainSkill and mainSkill.crit == 0 then
			for _, line in ipairs(lines) do
				local effect = line:match("^(.+) if you've dealt a Critical Strike in the past 8 seconds$")
				if effect and parsesAsMod(effect) then
					local best
					for _, g in ipairs(groups) do
						for _, sk in ipairs(g.skills) do
							if not g.main and sk.hits and sk.crit > 0 and sk.hitRate > 0 then
								local uptime = 1 - (1 - sk.crit / 100) ^ (sk.hitRate * 8)
								if not best or uptime > best.uptime then best = { skill = sk.name, crit = sk.crit, hitRate = sk.hitRate, uptime = uptime } end
							end
						end
					end
					local full = withLines({ effect }, function(o) return dpsOf(o) end)
					cross[#cross + 1] = { kind = "critRecently", line = line, effect = effect, source = best,
						dpsWith = full, dps = base.CombinedDPS or 0 }
				end
			end
		end
		for _, g in ipairs(groups) do
			if not g.main and not g.slot:match("Swap") then
				for _, gem in ipairs(g.gems) do
					if gem.enabled and gem.name == "Combustion" then
						local sk = g.skills[1]
						local works = sk and sk.hits and (sk.ignites or (sk.fireOnHit and sk.igniteChance > 0)) or false
						local line = "Nearby Enemies have -10% to Fire Resistance"
						cross[#cross + 1] = { kind = "combustion", skill = sk and sk.name or "", works = works,
							line = line, dps = base.CombinedDPS or 0,
							dpsWith = works and withLines({ line }, function(o) return dpsOf(o) end) or (base.CombinedDPS or 0) }
					end
				end
			end
		end
		withConfig(original, modeChanges(original, mode or "conservative"), function() end)
		return { base = base, passives = passives, groups = groups, supports = supports, reserved = reserved,
			cross = cross, charges = { endurance = original.useEnduranceCharges == true, frenzy = original.useFrenzyCharges == true,
			power = original.usePowerCharges == true }, lines = lines }
	end)
end

return api
