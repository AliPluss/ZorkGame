 
 /*
  ============================================================
  JAVASCRIPT GAME LOGIC OVERVIEW – WHY THIS STRUCTURE?
  ============================================================

  This JavaScript code implements the entire text adventure game logic.
  The main design idea is to separate:
    - static game data (locations, items, NPCs)
    - dynamic game state (what is happening right now)
    - DOM references (HTML elements)
    - logic functions (movement, combat, inventory, etc.)
    - command parsing (turn user text into actions)

  1. INITIAL_LOCATIONS (static world definition)
     - I use a single object (INITIAL_LOCATIONS) as a mini "map database".
     - Each key (forest, village, cave...) is a location ID.
     - Each location describes:
       - name: what to show to the player
       - description: the flavor text
       - items: what objects lie on the ground there
       - exits: where you can go from that location (nord/sør/øst/vest)
       - npc/enemy: optional fields for special characters.
     - This makes it easy to change the story by editing data instead of rewriting code.

  2. world (deep clone of INITIAL_LOCATIONS)
     - I clone INITIAL_LOCATIONS into "world" so we can safely modify item arrays
       during the game (e.g., removing items when picked up).
     - I keep INITIAL_LOCATIONS as a "template" that never changes, which is useful
       if we ever want a reset or a new game.

  3. gameState (mutable current state)
     - gameState is a single object that tracks everything that changes:
       - currentLocation, inventory, equipped items, health values,
         combat flags, story flags (hasKey, trollDefeated, etc.).
     - Because all game-changing data is concentrated here, it’s easy to reason about
       what is happening at any moment in the game.

  4. DOM references
     - I cache references to key HTML elements (output, input, buttons, stats)
       using getElementById / querySelectorAll.
     - This avoids repeatedly searching the DOM and makes code shorter and clearer.
     - IDs and classes in HTML are chosen specifically to connect them to JS logic.

  5. Helper functions
     - addOutput(text): Adds a line to the terminal and auto-scrolls to bottom.
       This centralizes how we print text, so the rest of the code just calls addOutput().
     - updateHUD(): Refreshes the stats at the top (health, weapon, armor, bag)
       whenever gameState changes.

  6. describeLocation()
     - Given a location (or using the current one), it prints:
       - the location name
       - the description
       - visible items (filtered based on story rules, like hiding chest until you have key)
       - enemy or NPC hints.
     - This function is responsible only for describing; it does not change gameState
       (except indirectly via story conditions if needed). That keeps responsibilities clear.

  7. handleCommand(cmd)
     - Central brain for the player's text input.
     - Steps:
       a) normalize: toLowerCase() + trim() so user input is tolerant of spaces/case.
       b) echo the input to the terminal so player sees what they typed.
       c) check if game is already over (gameWon).
       d) dispatch: check which type of command it matches and call the correct handler:
          - movement (nord/sør/øst/vest)
          - inventory/status/see
          - plukk/kast/utstyr/fjern
          - angrip/forsvar/snakk
     - This creates a simple "command router" instead of having logic scattered everywhere.

  8. Logical handlers (movement, inventory, combat, talking)
     - handleMovement(direction): checks for special rules (troll blocking, no treasure),
       then updates currentLocation and calls describeLocation().
     - showInventory() and showStatus(): read gameState and print it in a friendly format.
     - handlePickup(item) and handleDrop(item): move items between world[location].items
       and gameState.inventory, with special checks for the treasure chest.
     - handleEquip(item) and handleUnequip(item): manage equipped weapon/armor and
       update HUD.
     - handleAttack() and handleDefend(): implement the turn-based combat with the troll,
       including damage calculation, death, and winning logic.
     - handleTalk(): shows different dialogue depending on whether you've already talked
       to the wizard or not.

  9. Event listeners
     - I listen for:
       - click on the SEND button
       - Enter key press in the input field
       - clicks on quick command buttons
     - All these eventually call handleCommand(...), so there is only one place
       that interprets commands. This avoids duplication and keeps behavior consistent.

  10. initGame()
      - This function runs once at the end:
        - prints intro text
        - describes the starting location (forest)
        - updates the HUD to match initial state
        - focuses the input box so the player can start typing immediately.
      - It makes the game "ready to play" as soon as the script loads.

  Why this structure?
  - It keeps the game logic modular and readable.
  - Easy to extend: you can add new commands, items, locations, or enemies
    by adding more data and handler functions.
  - Clear separation between:
    HTML (structure) + CSS (look) + JS (logic).
*/



 // ============================================================
  // Game world definition (static data that does NOT change)
  // ============================================================
  // This object describes all locations in the game.
  // Each key (forest, village, cave...) is an internal ID for a place.
  const INITIAL_LOCATIONS = {
    // ---- Forest location ----
    forest: {
      // Human-readable name shown to the player
      name: 'Skogen',
      // Text description shown when the player is in this location
      description:
        'Du står i en mørk skog. Trærne kaster lange skygger. Du ser en vei mot nord som fører til en landsby, og en sti mot øst som forsvinner inn i skogen. Mot sør ser du en gammel bro.',
      // Items that are lying on the ground in this location at the start
      items: ['pinne', 'stein'],
      // Possible exits (directions) from this location and where they lead
      // "nord" → go to "village", "øst" → go to "cave", "sør" → go to "bridge"
      exits: { nord: 'village', øst: 'cave', sør: 'bridge' }
    },

    // ---- Village location ----
    village: {
      name: 'Landsbyen',
      description:
        'En liten, forlatt landsby. Husene er forfalne. Du ser en gammel mann i lilla kappe som står ved en brønn. Mot sør leder veien tilbake til skogen.',
      // Items in the village at the start (bread and sword)
      items: ['brød', 'sverd'],
      // From the village you can only go south back to the forest
      exits: { sør: 'forest' },
      // "npc" marks that there is a non-player character here (the wizard)
      npc: 'wizard'
    },

    // ---- Cave location ----
    cave: {
      name: 'Hulen',
      description:
        'En fuktig hule med glinsende krystaller på veggene. Du hører drypping av vann. Mot vest kommer du tilbake til skogen.',
      // Items inside the cave: torch and shield
      items: ['fakkel', 'skjold'],
      // Only exit is west, which leads back to the forest
      exits: { vest: 'forest' }
    },

    // ---- Bridge location ----
    bridge: {
      name: 'Broen',
      description:
        'En gammel trebro som svaier farlig over en dyp kløft. På den andre siden ser du en tårnruiner. En stor, slem troll blokkerer veien! Mot nord kommer du tilbake til skogen.',
      // No items on the bridge initially
      items: [],
      // From the bridge you can go north to the forest or south to the tower
      exits: { nord: 'forest', sør: 'tower' },
      // There is an enemy here: the troll guarding the way
      enemy: 'troll'
    },

    // ---- Tower location ----
    tower: {
      name: 'Tårnet',
      description:
        'Ruinene av et gammelt steintårn. I midten ser du en låst skattekiste som glinser i sollyset. Mot nord er broen.',
      // The treasure chest is located here
      items: ['skattekiste'],
      // Only exit is north, back to the bridge
      exits: { nord: 'bridge' }
    }
  };

  // ============================================================
  // Clone world so we can mutate item arrays safely
  // ============================================================
  // We use JSON.parse(JSON.stringify(...)) to make a deep copy of INITIAL_LOCATIONS.
  // Reason: we want to modify items (add/remove) during the game without changing
  // the original INITIAL_LOCATIONS constant. That original object acts like a template.
  const world = JSON.parse(JSON.stringify(INITIAL_LOCATIONS));

  // ============================================================
  // Game state (mutable object representing current situation)
  // ============================================================
  // This object stores everything about the current game session.
  const gameState = {
    // ID of the location where the player currently is
    currentLocation: 'forest',
    // Items the player is carrying
    inventory: [],
    // What the player has equipped (weapon and armor)
    equipped: { weapon: null, armor: null },
    // Player's current health points (0–100)
    playerHealth: 100,
    // Current enemy's health during combat (0 when no combat)
    enemyHealth: 0,
    // Whether we are currently in combat or not
    inCombat: false,
    // Becomes true when the player wins or dies to stop further actions
    gameWon: false,
    // Whether the player has obtained the key from the troll
    hasKey: false,
    // Whether the player has already talked to the wizard at least once
    hasSpokenToWizard: false,
    // Whether the troll on the bridge has been defeated
    trollDefeated: false,
    // Whether the final treasure has been found/opened
    treasureFound: false
  };

  // ============================================================
  // DOM elements (links to HTML elements on the page)
  // ============================================================
  // We cache these elements in variables so we can quickly update them later.

  // The scrollable "terminal" where game text is displayed
  const outputEl = document.getElementById('output');
  // The text input where the player types commands
  const inputEl = document.getElementById('commandInput');
  // The SEND button next to the input
  const sendBtn = document.getElementById('sendButton');
  // Small quick command buttons (hjelp, se, inventory, status)
  const quickButtons = document.querySelectorAll('.quick-commands button');

  // Elements in the header HUD showing stats
  const statHealthEl = document.getElementById('statHealth');
  const statWeaponEl = document.getElementById('statWeapon');
  const statArmorEl = document.getElementById('statArmor');
  const statInventoryEl = document.getElementById('statInventory');

  // ============================================================
  // Helper: add line to output
  // ============================================================
  /**
   * Adds a new line of text to the terminal area.
   * @param {string} text - The text to display.
   */
  function addOutput(text) {
    // Create a new <div> to hold one line of text
    const line = document.createElement('div');
    // Assign a CSS class so it gets the correct styling
    line.className = 'terminal-line';
    // Set the text content (plain text, not HTML to avoid injection)
    line.textContent = text;
    // Append the new line to the output container
    outputEl.appendChild(line);
    // Scroll to the bottom so the latest line is always visible
    outputEl.scrollTop = outputEl.scrollHeight;
  }

  // ============================================================
  // Helper: update HUD (stats at the top)
  // ============================================================
  /**
   * Updates the visual HUD (health, weapon, armor, inventory count)
   * based on the current gameState values.
   */
  function updateHUD() {
    // Show current health as "X/100 ❤️"
    statHealthEl.textContent = `${gameState.playerHealth}/100 ❤️`;
    // Show current weapon, or "None" if not equipped
    statWeaponEl.textContent = gameState.equipped.weapon || 'None';
    // Show current armor, or "None" if not equipped
    statArmorEl.textContent = gameState.equipped.armor || 'None';
    // Show how many items are in the inventory
    statInventoryEl.textContent = `${gameState.inventory.length} items 🎒`;
  }

  // ============================================================
  // Describe current location
  // ============================================================
  /**
   * Prints a description of the current location (or a specific one).
   * @param {string} [locationKey] - Optional ID of a location.
   *   If not provided, we use gameState.currentLocation.
   */
  function describeLocation(locationKey) {
    // If a locationKey is passed, use it, otherwise use the current location.
    const key = locationKey || gameState.currentLocation;
    // Get the location object from the world data.
    const loc = world[key];
    // If no such location exists, stop (safety check).
    if (!loc) return;

    // Blank line for spacing in the terminal
    addOutput('');
    // Show the location name with an icon
    addOutput(`📍 ${loc.name}`);
    // Show the main description
    addOutput(loc.description);

    // ----- Show items in this location -----
    // We only show items array if it exists and is not empty.
    if (loc.items && loc.items.length > 0) {
      // Filter items to hide some based on story rules.
      const visibleItems = loc.items.filter((item) => {
        // Hide the chest if player does not have the key yet.
        if (item === 'skattekiste' && !gameState.hasKey) return false;
        // Hide sword if the player already has it.
        if (item === 'sverd' && gameState.inventory.includes('sverd')) return false;
        // Hide shield if the player already has it.
        if (item === 'skjold' && gameState.inventory.includes('skjold')) return false;
        // Otherwise the item is visible.
        return true;
      });

      // If any items remain visible, display them as a comma separated list.
      if (visibleItems.length > 0) {
        addOutput(`Du ser: ${visibleItems.join(', ')}`);
      }
    }

    // ----- Show enemy info (troll) if present and alive -----
    if (loc.enemy === 'troll' && !gameState.trollDefeated) {
      addOutput('⚔️ En TROLL står i veien! Du må beseire den for å komme videre!');
    }

    // ----- Show NPC info (wizard) if present and not yet spoken to -----
    if (loc.npc === 'wizard' && !gameState.hasSpokenToWizard) {
      addOutput('🧙 Den gamle mannen ser på deg med vise øyne.');
    }
  }

  // ============================================================
  // Main command handler
  // ============================================================
  /**
   * Takes raw command text from the player, normalizes it,
   * decides which action to perform, and calls the right function.
   * @param {string} cmd - Raw command as typed by the player.
   */
  function handleCommand(cmd) {
    // Convert command to lower case and remove extra spaces
    // so "  Nord  " and "nord" are treated the same.
    const command = cmd.toLowerCase().trim();
    // If the command is now empty, do nothing.
    if (!command) return;

    // Echo the command back in the terminal with a ">" prefix
    // to show what the player typed.
    addOutput(`> ${cmd}`);

    // If the game has ended (win or death), ignore further commands.
    if (gameState.gameWon) {
      addOutput('Spillet er ferdig! Refresh siden for å spille igjen.');
      return;
    }

    // ----- HELP command -----
    if (command === 'hjelp' || command === 'help') {
      addOutput('');
      addOutput('=== KOMMANDOER ===');
      addOutput('Bevegelse: nord, sør, øst, vest');
      addOutput('Handlinger: se, undersøk, plukk [gjenstand], kast [gjenstand]');
      addOutput('Utstyr: utstyr [gjenstand], fjern [gjenstand]');
      addOutput('Kampf: angrip, forsvar');
      addOutput('Sosial: snakk');
      addOutput('Info: inventory, status, hjelp');
      return;
    }

    // ----- MOVEMENT commands -----
    // If the command is exactly one of the direction words,
    // we pass it to the movement handler.
    if (['nord', 'sør', 'øst', 'vest'].includes(command)) {
      handleMovement(command);
      return;
    }

    // ----- INVENTORY shortcuts -----
    if (command === 'inventory' || command === 'inv' || command === 'i') {
      showInventory();
      return;
    }

    // ----- STATUS -----
    if (command === 'status') {
      showStatus();
      return;
    }

    // ----- LOOK / EXAMINE -----
    if (command === 'se' || command === 'undersøk') {
      describeLocation();
      return;
    }

    // ----- PICK UP item (plukk X) -----
    if (command.startsWith('plukk ')) {
      // Extract everything after "plukk " as the item name.
      const item = command.substring(6).trim();
      handlePickup(item);
      return;
    }

    // ----- DROP item (kast X) -----
    if (command.startsWith('kast ')) {
      const item = command.substring(5).trim();
      handleDrop(item);
      return;
    }

    // ----- EQUIP item (utstyr X) -----
    if (command.startsWith('utstyr ')) {
      const item = command.substring(7).trim();
      handleEquip(item);
      return;
    }

    // ----- UNEQUIP item (fjern X) -----
    if (command.startsWith('fjern ')) {
      const item = command.substring(6).trim();
      handleUnequip(item);
      return;
    }

    // ----- ATTACK / START COMBAT -----
    if (command === 'angrip' || command === 'slåss') {
      handleAttack();
      return;
    }

    // ----- DEFEND -----
    if (command === 'forsvar') {
      handleDefend();
      return;
    }

    // ----- TALK -----
    if (command === 'snakk' || command === 'prat') {
      handleTalk();
      return;
    }

    // If none of the above matched, show an "unknown command" message.
    addOutput("Jeg forstår ikke den kommandoen. Skriv 'hjelp' for kommandoer.");
  }

  // ============================================================
  // Movement
  // ============================================================
  /**
   * Handles moving the player in one direction if possible.
   * @param {string} direction - One of "nord", "sør", "øst", "vest".
   */
  function handleMovement(direction) {
    // Get the location object for where the player currently is.
    const loc = world[gameState.currentLocation];

    // Special rule: on the bridge, you cannot go south to the tower
    // until the troll has been defeated.
    if (gameState.currentLocation === 'bridge' && direction === 'sør' && !gameState.trollDefeated) {
      addOutput('Trollen blokkerer veien! Du må beseire den først!');
      return;
    }

    // Special rule: from the tower, you cannot leave without the treasure
    // (story choice; can be adjusted).
    if (gameState.currentLocation === 'tower' && !gameState.hasKey && !gameState.treasureFound) {
      addOutput('Du kan ikke forlate tårnet uten skatten! Du trenger nøkkelen fra trollkongen.');
      return;
    }

    // Look up where this direction leads from the current location.
    const nextLocationKey = loc.exits[direction];

    // If there is a valid exit in that direction, move the player.
    if (nextLocationKey) {
      // Update the currentLocation in the global gameState.
      gameState.currentLocation = nextLocationKey;
      // Describe the new place to the player.
      describeLocation(nextLocationKey);
    } else {
      // If there is no exit in that direction, show a message.
      addOutput('Du kan ikke gå den veien.');
    }
  }

  // ============================================================
  // Inventory display
  // ============================================================
  /**
   * Shows the player's inventory and equipped items.
   */
  function showInventory() {
    addOutput('');
    addOutput('🎒 INVENTORY:');
    // If the inventory is empty, say so.
    if (gameState.inventory.length === 0) {
      addOutput('Ryggsekken din er tom.');
    } else {
      // Otherwise list every item on a separate line.
      gameState.inventory.forEach((item) => addOutput('- ' + item));
    }

    // If there is any equipment, list it as well.
    if (gameState.equipped.weapon || gameState.equipped.armor) {
      addOutput('');
      addOutput('⚔️ UTSTYRT:');
      if (gameState.equipped.weapon) addOutput('Våpen: ' + gameState.equipped.weapon);
      if (gameState.equipped.armor) addOutput('Rustning: ' + gameState.equipped.armor);
    }
  }

  // ============================================================
  // Status display
  // ============================================================
  /**
   * Shows the player's health, position and equipment in a compact form.
   */
  function showStatus() {
    const loc = world[gameState.currentLocation];
    addOutput('');
    addOutput(`❤️ Helse: ${gameState.playerHealth}/100`);
    addOutput(`📍 Posisjon: ${loc ? loc.name : 'Ukjent'}`);
    if (gameState.equipped.weapon) addOutput(`⚔️ Våpen: ${gameState.equipped.weapon}`);
    if (gameState.equipped.armor) addOutput(`🛡️ Rustning: ${gameState.equipped.armor}`);
  }

  // ============================================================
  // Pickup items
  // ============================================================
  /**
   * Handles picking up an item from the current location.
   * @param {string} item - Name of the item the player wants to pick up.
   */
  function handlePickup(item) {
    const locKey = gameState.currentLocation;
    const loc = world[locKey];

    // Special case: treasure chest logic.
    if (item === 'skattekiste') {
      // Player needs the key first.
      if (!gameState.hasKey) {
        addOutput('Skattekisten er låst! Du trenger en nøkkel.');
        return;
      }
      // Player has key -> win the game.
      addOutput('🎉 Du åpner skattekisten med nøkkelen!');
      addOutput('Inne finner du den legendariske GULLKRONEN!');
      addOutput('');
      addOutput('=== DU VANT SPILLET! ===');
      addOutput('Gratulerer! Du har fullført eventyret i Skyggens Dal!');
      gameState.gameWon = true;
      gameState.treasureFound = true;
      return;
    }

    // Normal items (like sword, shield, bread...)
    if (loc.items && loc.items.includes(item)) {
      // Remove the item from the location's item list.
      loc.items = loc.items.filter((i) => i !== item);
      // Add the item to the player's inventory.
      gameState.inventory.push(item);
      addOutput('Du plukket opp: ' + item);
      // Update HUD since inventory count changed.
      updateHUD();
    } else {
      // Item was not found at this location.
      addOutput('Kan ikke finne: ' + item);
    }
  }

  // ============================================================
  // Drop items
  // ============================================================
  /**
   * Handles dropping an item from inventory onto the ground.
   * @param {string} item - Name of the item to drop.
   */
  function handleDrop(item) {
    // Check that the player actually has this item.
    if (!gameState.inventory.includes(item)) {
      addOutput('Du har ikke: ' + item);
      return;
    }
    // Get the current location object.
    const loc = world[gameState.currentLocation];
    // Ensure loc.items is an array; create one if it doesn't exist.
    if (!loc.items) loc.items = [];
    // Put the item on the ground in this location.
    loc.items.push(item);
    // Remove the item from the inventory.
    gameState.inventory = gameState.inventory.filter((i) => i !== item);
    addOutput('Du kastet: ' + item);
    // Update HUD since inventory count changed.
    updateHUD();
  }

  // ============================================================
  // Equip items
  // ============================================================
  /**
   * Handles equipping an item as weapon or armor.
   * @param {string} item - Name of the item to equip.
   */
  function handleEquip(item) {
    // First check whether the player actually owns this item
    // (either in inventory or already equipped).
    const hasItem =
      gameState.inventory.includes(item) ||
      gameState.equipped.weapon === item ||
      gameState.equipped.armor === item;

    if (!hasItem) {
      addOutput(`Du har ikke ${item} i inventory.`);
      return;
    }

    // Equipping the sword
    if (item === 'sverd') {
      gameState.equipped.weapon = 'sverd';
      // Remove sword from inventory when it becomes equipped.
      gameState.inventory = gameState.inventory.filter((i) => i !== 'sverd');
      addOutput('⚔️ Du utstyrte sverdet! Angrep økt!');
    }
    // Equipping the shield
    else if (item === 'skjold') {
      gameState.equipped.armor = 'skjold';
      gameState.inventory = gameState.inventory.filter((i) => i !== 'skjold');
      addOutput('🛡️ Du utstyrte skjoldet! Forsvar økt!');
    }
    // Any other item cannot be equipped
    else {
      addOutput('Du kan ikke utstyre: ' + item);
    }
    // Update HUD since weapon/armor changed.
    updateHUD();
  }

  // ============================================================
  // Unequip items
  // ============================================================
  /**
   * Handles removing an item from equipment back into inventory.
   * @param {string} item - Name of the item to unequip.
   */
  function handleUnequip(item) {
    // If the item is currently equipped as a weapon, unequip it.
    if (gameState.equipped.weapon === item) {
      gameState.equipped.weapon = null;
      gameState.inventory.push(item);
      addOutput(`Du fjernet ${item} fra utstyr.`);
    }
    // If the item is currently equipped as armor, unequip it.
    else if (gameState.equipped.armor === item) {
      gameState.equipped.armor = null;
      gameState.inventory.push(item);
      addOutput(`Du fjernet ${item} fra utstyr.`);
    }
    // Otherwise, the item is not equipped.
    else {
      addOutput(`${item} er ikke utstyrt.`);
    }
    // Update HUD because equipment changed.
    updateHUD();
  }

  // ============================================================
  // Combat: attack
  // ============================================================
  /**
   * Handles the attack action during combat with the troll.
   */
  function handleAttack() {
    // The only combat scenario is at the bridge vs. the troll.
    if (gameState.currentLocation === 'bridge' && !gameState.trollDefeated) {
      // If combat has not yet started, initialize it.
      if (!gameState.inCombat) {
        gameState.inCombat = true;
        gameState.enemyHealth = 50; // troll's starting health
        addOutput('');
        addOutput('⚔️ KAMP STARTET!');
        addOutput('Trollen brøler og angriper!');
        addOutput('Troll Helse: 50/50');
        return;
      }

      // ----- Player's attack -----
      // Base damage is 10, but increased if sword is equipped.
      let damage = 10;
      if (gameState.equipped.weapon === 'sverd') damage = 25;

      // Calculate new enemy health, ensuring it does not go below 0.
      const newEnemyHealth = Math.max(0, gameState.enemyHealth - damage);
      gameState.enemyHealth = newEnemyHealth;
      addOutput(`Du angriper trollen for ${damage} skade!`);

      // If troll dies as a result of this attack:
      if (newEnemyHealth <= 0) {
        addOutput('💀 Trollen faller! Du fant en NØKKEL på kroppen!');
        gameState.trollDefeated = true;
        gameState.inCombat = false;
        gameState.hasKey = true;
        gameState.enemyHealth = 0;
        gameState.inventory.push('nøkkel');
        addOutput('Veien sør til tårnet er nå åpen!');
        updateHUD();
        return;
      }

      // ----- Troll's counter-attack -----
      // Base troll damage, reduced if player has a shield equipped.
      let trollDamage = 15;
      if (gameState.equipped.armor === 'skjold') trollDamage = 7;

      const newPlayerHealth = Math.max(0, gameState.playerHealth - trollDamage);
      gameState.playerHealth = newPlayerHealth;
      addOutput(`Trollen slår tilbake for ${trollDamage} skade!`);
      addOutput(`Troll Helse: ${newEnemyHealth}/50`);
      addOutput(`Din Helse: ${newPlayerHealth}/100`);

      // If the player's health reaches 0, the game ends.
      if (newPlayerHealth <= 0) {
        addOutput('');
        addOutput('💀 Du døde! Spillet er over.');
        addOutput('Refresh siden for å prøve igjen.');
        gameState.gameWon = true;
      }
      // Update HUD after damage calculation.
      updateHUD();
    } else {
      // If we are not on the bridge or troll already defeated, no enemy here.
      addOutput('Det er ingen fiende her å angripe.');
    }
  }

  // ============================================================
  // Combat: defend
  // ============================================================
  /**
   * Handles the defend action during combat with the troll.
   */
  function handleDefend() {
    // You can only defend if combat is currently active.
    if (!gameState.inCombat) {
      addOutput('Det er ingen kamp akkurat nå.');
      return;
    }

    addOutput('Du holder skjoldet høyt og forsvarer deg!');
    // Base damage taken while defending is lower than attacking.
    let trollDamage = 5;
    // With shield equipped, damage is reduced even further.
    if (gameState.equipped.armor === 'skjold') trollDamage = 2;

    const newPlayerHealth = Math.max(0, gameState.playerHealth - trollDamage);
    gameState.playerHealth = newPlayerHealth;
    addOutput(
      `Trollen angriper, men du blokkerer mesteparten! Du tar ${trollDamage} skade.`
    );
    addOutput(`Din Helse: ${newPlayerHealth}/100`);

    if (newPlayerHealth <= 0) {
      addOutput('');
      addOutput('💀 Du døde! Spillet er over.');
      addOutput('Refresh siden for å prøve igjen.');
      gameState.gameWon = true;
      gameState.inCombat = false;
    }
    updateHUD();
  }

  // ============================================================
  // Talk to NPC
  // ============================================================
  /**
   * Handles talking to NPCs (currently only the wizard in the village).
   */
  function handleTalk() {
    // If in the village and we have not yet spoken to the wizard,
    // show the full introductory dialogue.
    if (gameState.currentLocation === 'village' && !gameState.hasSpokenToWizard) {
      addOutput('');
      addOutput("🧙 Trollmannen: 'Hei reisende! Jeg ser du er på eventyr.'");
      addOutput("🧙 'Trollkongen vokter tårnet mot sør over broen.'");
      addOutput("🧙 'Ta dette sverdet fra landsbyen - du kommer til å trenge det!'");
      addOutput("🧙 'Finn også et skjold i hulen mot øst. Lykke til!'");
      gameState.hasSpokenToWizard = true;
    }
    // If we talk to him again, show a shorter reminder.
    else if (gameState.currentLocation === 'village') {
      addOutput("🧙 Trollmannen: 'Husk, sverd og skjold vil hjelpe deg mot trollen!'");
    }
    // In any other location, there is nobody to talk to.
    else {
      addOutput('Det er ingen her å snakke med.');
    }
  }

  // ============================================================
  // Event listeners (connect UI to game logic)
  // ============================================================
  // These listeners listen for clicks/keys and call handleCommand() appropriately.

  // When the SEND button is clicked:
  sendBtn.addEventListener('click', () => {
    const value = inputEl.value;
    // Ignore if the input is empty or only spaces.
    if (!value.trim()) return;
    // Process the command.
    handleCommand(value);
    // Clear the input field.
    inputEl.value = '';
    // Put the keyboard focus back in the input for convenience.
    inputEl.focus();
  });

  // When the user presses a key while inside the input:
  inputEl.addEventListener('keydown', (e) => {
    // If the key was Enter, we want to send the command.
    if (e.key === 'Enter') {
      // Prevent default behavior (like form submission).
      e.preventDefault();
      const value = inputEl.value;
      if (!value.trim()) return;
      handleCommand(value);
      inputEl.value = '';
    }
  });

  // For each quick command button ("hjelp", "se", "inventory", "status"):
  quickButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      // Read the value from the custom attribute data-cmd.
      const cmd = btn.getAttribute('data-cmd');
      // Call the command handler as if the player had typed it.
      handleCommand(cmd);
      inputEl.focus();
    });
  });

  // ============================================================
  // Initial setup when page loads
  // ============================================================
  /**
   * Initializes the game: prints intro text, describes the first location,
   * updates the HUD, and focuses the input box.
   */
  function initGame() {
    addOutput('=== SKYGGENS DAL ===');
    addOutput('Velkommen til eventyret! Du våkner i en mørk skog uten minner om hvordan du kom hit...');
    addOutput("Skriv 'hjelp' for å se tilgjengelige kommandoer.");
    addOutput('');
    // Start in the forest (explicitly describe it).
    describeLocation('forest');
    // Sync HUD with initial gameState values.
    updateHUD();
    // Place cursor in the input so the player can start typing immediately.
    inputEl.focus();
  }

  // Call initGame() once to start the game as soon as the script loads.
  initGame();