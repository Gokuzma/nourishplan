import { useState, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { StorageLocation, InventoryItem, RemovalReason } from '../types/database'
import type { BarcodeProduct } from '../utils/barcodeLookup'
import { useInventoryItems, useRemoveInventoryItem, useConsolidateInventory, useDiscardInventoryItems, useUpdateInventoryItem } from '../hooks/useInventory'
import { getExpiryUrgency, planInventoryConsolidation } from '../utils/inventory'
import { InventoryItemRow } from '../components/inventory/InventoryItemRow'
import { AddInventoryItemModal } from '../components/inventory/AddInventoryItemModal'
import { BulkAddInventoryModal } from '../components/inventory/BulkAddInventoryModal'
import { BarcodeScanner } from '../components/inventory/BarcodeScanner'
import { QuickScanMode } from '../components/inventory/QuickScanMode'
import { ReadyMealReviewModal } from '../components/inventory/ReadyMealReviewModal'
import { Nameplate, StoryHead, Folio } from '../components/editorial'
import { Icon } from '../components/Icon'
import { categorizeFoodName } from '../utils/groceryGeneration'
import { SplitItemModal } from '../components/inventory/SplitItemModal'
import { MyFoodsPanel } from '../components/food/MyFoodsPanel'
import { useCustomFoods } from '../hooks/useCustomFoods'
import { AlwaysOnHandPanel } from '../components/inventory/AlwaysOnHandPanel'
import { SpiceRack } from '../components/inventory/SpiceRack'
import { useAlwaysOnHand, useAddAlwaysOnHand, useSetOnHand } from '../hooks/useAlwaysOnHand'
import { basicCovering, isBasicFor } from '../../supabase/functions/_shared/foodNames'
import { isDrinkName } from '../../supabase/functions/_shared/houseFood'
import { anyMatchesSearch } from '../utils/search'

// The marks an item carries, then kinds of food worked out from its name the
// way the grocery list files it
/** On the spice rack: a jar switched on there covers this stock item */
const onSpiceRack = (rackNames: string[], item: InventoryItem) => rackNames.some(name => isBasicFor(name, item.food_name))
const foodKind = (category: string) => (item: InventoryItem) => !item.eat_as_is && categorizeFoodName(item.food_name) === category
const INVENTORY_FILTERS: { label: string; matches: (item: InventoryItem) => boolean }[] = [
  // Fresh in from a shop, wherever it was filed: to give each its place and details
  { label: 'Just added', matches: item => Date.now() - new Date(item.created_at).getTime() < 2 * 86400000 },
  // No label at all, or only an estimate or a barcode record: to check against the package
  { label: 'Needs checking', matches: item => !item.is_leftover && !item.leftover_from_recipe_id && (item.serving_calories == null || item.nutrition_source != null) },
  { label: 'Snacks', matches: item => item.eat_as_is === true && !isDrinkName(item.food_name) },
  { label: 'Ready meals', matches: item => item.is_ready_meal === true },
  { label: 'Use up', matches: item => item.use_up === true },
  { label: 'Opened', matches: item => item.is_opened === true },
  // "Chicken broth" is filed with meat by its name; it is not meat to someone looking for meat
  { label: 'Meat & seafood', matches: item => foodKind('Meat & Seafood')(item) && !/broth|stock|bouillon|soup|gravy/i.test(item.food_name) },
  { label: 'Produce', matches: foodKind('Produce') },
  { label: 'Dairy', matches: foodKind('Dairy') },
  { label: 'Bakery', matches: foodKind('Bakery') },
  { label: 'Dry goods', matches: foodKind('Pantry/Dry Goods') },
  { label: 'Sauces & spices', matches: foodKind('Condiments & Spices') },
  { label: 'Drinks', matches: item => foodKind('Beverages')(item) || (item.eat_as_is === true && isDrinkName(item.food_name)) },
]

const TABS: { label: string; value: StorageLocation; icon: 'pantry' | 'fridge' | 'freezer' | 'home' }[] = [
  { label: 'Fridge', value: 'fridge', icon: 'fridge' },
  { label: 'Freezer', value: 'freezer', icon: 'freezer' },
  { label: 'Pantry', value: 'pantry', icon: 'pantry' },
  // Toilet paper, paper towels and the like: kept count of, never read as food
  { label: 'Household', value: 'household', icon: 'home' },
]

export function InventoryPage() {
  // A link can open one place, already searched: a leftover from the Today page opens on it in the fridge
  const [searchParams] = useSearchParams()
  const linkedWhere = searchParams.get('where')
  const [activeTab, setActiveTab] = useState<StorageLocation>(
    TABS.some(tab => tab.value === linkedWhere) ? linkedWhere as StorageLocation : 'pantry'
  )
  // The household's own foods are a fourth tab: not stock, so the stock's list and tools give way to them
  const [showFoods, setShowFoods] = useState(false)
  // The basics always in the house, to run down and check: in place of the stock's list too
  const [showBasics, setShowBasics] = useState(false)
  const { data: basics = [] } = useAlwaysOnHand()
  const addBasics = useAddAlwaysOnHand()
  const setOnHand = useSetOnHand()
  const { data: myFoods = [] } = useCustomFoods()
  const updateItem = useUpdateInventoryItem()
  const [showAddModal, setShowAddModal] = useState(false)
  const [showBulkAdd, setShowBulkAdd] = useState(false)
  const [receiptFiles, setReceiptFiles] = useState<File[] | null>(null)
  const [editItem, setEditItem] = useState<InventoryItem | null>(null)
  // The pack being split into an item for each food in it
  const [splitItem, setSplitItem] = useState<InventoryItem | null>(null)
  const [showScanner, setShowScanner] = useState(false)
  const [showQuickScan, setShowQuickScan] = useState(false)
  const [showReadyMeals, setShowReadyMeals] = useState(false)
  const [scanResult, setScanResult] = useState<{ product: BarcodeProduct | null; barcode: string } | null>(null)

  const { data: placeItems, isPending } = useInventoryItems(activeTab)
  const { data: pantryItems = [] } = useInventoryItems('pantry')
  const { data: fridgeItems = [] } = useInventoryItems('fridge')
  const { data: freezerItems = [] } = useInventoryItems('freezer')
  const { data: householdItems = [] } = useInventoryItems('household')
  // A jar on the spice rack is always there: it shows on the rack, not in its place's list
  const rackNames = useMemo(() => basics.filter(basic => basic.on_hand).map(basic => basic.name), [basics])
  const items = useMemo(() => placeItems?.filter(item => !onSpiceRack(rackNames, item)), [placeItems, rackNames])
  const [showRackEdit, setShowRackEdit] = useState(false)
  // Search looks in every place at once, by name or brand
  const [search, setSearch] = useState(() => searchParams.get('search') ?? '')
  const query = search.trim().toLowerCase()
  // One filter at a time: a kind of item (snacks, ready meals...) or a kind of food (meat, produce...)
  const [filter, setFilter] = useState<string | null>(null)
  const activeFilter = INVENTORY_FILTERS.find(option => option.label === filter)
  // The order of the list: what goes off first, by name, or what came in last
  const [sortBy, setSortBy] = useState<'expiry' | 'name' | 'added'>('expiry')
  const foundItems = query || activeFilter
    // The filters are kinds of food: household supplies are found by name, or as just added
    ? [...pantryItems, ...fridgeItems, ...freezerItems, ...(activeFilter && activeFilter.label !== 'Just added' ? [] : householdItems)]
        .filter(item => !query || anyMatchesSearch([item.food_name, item.brand], query))
        .filter(item => !activeFilter || activeFilter.matches(item))
    : items
  const shownItems = foundItems && [...foundItems].sort((a, b) => {
    if (sortBy === 'added') return b.created_at.localeCompare(a.created_at)
    if (sortBy === 'expiry' && (a.expires_at ?? '') !== (b.expires_at ?? '')) {
      // Dated items first, soonest at the top; the undated follow by name
      if (!a.expires_at) return 1
      if (!b.expires_at) return -1
      return a.expires_at.localeCompare(b.expires_at)
    }
    return a.food_name.localeCompare(b.food_name)
  })
  const removeItem = useRemoveInventoryItem()
  const consolidate = useConsolidateInventory()
  const discardItems = useDiscardInventoryItems()

  const consolidationPlan = useMemo(
    () => planInventoryConsolidation([...pantryItems, ...fridgeItems, ...freezerItems, ...householdItems]),
    [pantryItems, fridgeItems, freezerItems, householdItems]
  )

  const expiredItems = useMemo(
    () => [...pantryItems, ...fridgeItems, ...freezerItems].filter(
      i => getExpiryUrgency(i.expires_at ?? null) === 'expired'
    ),
    [pantryItems, fridgeItems, freezerItems]
  )

  const counts = {
    pantry: pantryItems.filter(item => !onSpiceRack(rackNames, item)).length,
    fridge: fridgeItems.filter(item => !onSpiceRack(rackNames, item)).length,
    freezer: freezerItems.filter(item => !onSpiceRack(rackNames, item)).length,
    household: householdItems.length,
  }
  const total = pantryItems.length + fridgeItems.length + freezerItems.length + householdItems.length

  // Urgent: items urgently expiring (≤3 days) or already expired, across all locations
  const urgent = useMemo(() => {
    const all = [...pantryItems, ...fridgeItems, ...freezerItems]
    return all
      .filter(i => {
        const urgency = getExpiryUrgency(i.expires_at ?? null)
        return urgency === 'urgent' || urgency === 'expired'
      })
      .sort((a, b) => (a.expires_at ?? '').localeCompare(b.expires_at ?? ''))
      .slice(0, 5)
  }, [pantryItems, fridgeItems, freezerItems])

  function handleEdit(item: InventoryItem) {
    setEditItem(item)
    setScanResult(null)
    setShowAddModal(true)
  }

  function handleRemove(id: string, reason: RemovalReason) {
    removeItem.mutate({ id, reason })
  }

  function handleModalClose() {
    setShowAddModal(false)
    setEditItem(null)
    setScanResult(null)
  }

  function handleBarcodeFound(product: BarcodeProduct | null, barcode: string) {
    setShowScanner(false)
    setScanResult({ product, barcode })
    setEditItem(null)
    setShowAddModal(true)
  }

  const activeTabId = `tab-${activeTab}`
  const panelId = `panel-${activeTab}`

  return (
    <div className="paper px-4 md:px-8 pt-4 md:pt-6 pb-24 md:pb-8 font-sans">
      {/* Nameplate */}
      <div className="hidden md:block">
        <Nameplate
          left={`${total} items on the books`}
          title={<>The <span className="amp">Stock</span></>}
          right={`Pantry ${counts.pantry} · Fridge ${counts.fridge} · Freezer ${counts.freezer} · Household ${counts.household}`}
        />
      </div>
      {/* Story head */}
      <StoryHead
        kicker="INVENTORY"
        headline="The Stock"
        byline={urgent.length > 0 ? `Sorted by expiry\n${urgent.length} need${urgent.length === 1 ? 's' : ''} using` : null}
        size="sm"
      />

      {/* URGENT BAND */}
      {urgent.length > 0 && (
        <div
          style={{
            padding: '14px 16px',
            background: 'var(--urgent-bg)',
            color: 'var(--urgent-ink)',
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            flexWrap: 'wrap',
            borderTop: '2px solid var(--rule-c)',
            borderBottom: '2px solid var(--rule-c)',
            marginTop: 14,
          }}
        >
          <span
            className="stamp"
            style={{ color: 'var(--urgent-ink)', borderColor: 'var(--urgent-ink)', background: 'var(--urgent-stamp)' }}
          >
            Use soon!
          </span>
          <div
            className="mono"
            style={{ fontSize: 11, letterSpacing: '0.14em', textTransform: 'uppercase', flex: 1, minWidth: 0 }}
          >
            {urgent.map(u => u.food_name).join(' · ')} — expiring within 2 days
          </div>
        </div>
      )}

      {/* Duplicate rows band — repeated shopping trips used to stack one row
          per purchase; offer a one-tap merge */}
      {consolidationPlan.duplicateCount >= 2 && (
        <div
          className="flex items-center justify-between gap-3 flex-wrap no-print"
          style={{ padding: '12px 16px', border: '1.5px dashed var(--rule-c)', marginTop: 14 }}
        >
          <span className="mono" style={{ fontSize: 11, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--ink-dim)' }}>
            {consolidationPlan.duplicateCount} duplicate rows of the same items
          </span>
          <button
            type="button"
            onClick={() => consolidate.mutate(consolidationPlan)}
            disabled={consolidate.isPending}
            className="btn btn-sm"
          >
            {consolidate.isPending ? 'Tidying…' : 'Tidy up'}
          </button>
        </div>
      )}

      {/* Expired items band — expired food otherwise sits on the books forever */}
      {expiredItems.length > 0 && (
        <div
          className="flex items-center justify-between gap-3 flex-wrap no-print"
          style={{ padding: '12px 16px', border: '1.5px dashed var(--tomato)', marginTop: 14 }}
        >
          <span className="mono" style={{ fontSize: 11, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--ink-dim)' }}>
            {expiredItems.length} expired item{expiredItems.length === 1 ? '' : 's'} still on the books
          </span>
          <button
            type="button"
            onClick={() => discardItems.mutate(expiredItems.map(i => i.id))}
            disabled={discardItems.isPending}
            className="btn btn-sm"
            style={{ color: 'var(--tomato)', borderColor: 'var(--tomato)' }}
          >
            {discardItems.isPending ? 'Discarding…' : 'Discard expired'}
          </button>
        </div>
      )}

      {/* TABS + Add */}
      <div className="flex items-end justify-between gap-2 flex-wrap mt-4">
        <div role="tablist" className="tabs" style={{ flex: '1 1 auto', minWidth: 0 }}>
          {TABS.filter(tab => tab.value !== 'household').map(tab => (
            <button
              key={tab.value}
              type="button"
              id={`tab-${tab.value}`}
              role="tab"
              aria-selected={!showFoods && !showBasics && activeTab === tab.value}
              aria-controls={`panel-${tab.value}`}
              onClick={() => { setShowFoods(false); setShowBasics(false); setActiveTab(tab.value) }}
              className={`t ${!showFoods && !showBasics && activeTab === tab.value ? 'active' : ''}`}
            >
              <Icon name={tab.icon} size={16} />
              <span>{tab.label}</span>
              <span className="n">{counts[tab.value]}</span>
            </button>
          ))}
          <button
            type="button"
            id="tab-spices"
            role="tab"
            aria-selected={showBasics}
            aria-controls="panel-spices"
            onClick={() => { setShowFoods(false); setShowBasics(true) }}
            className={`t ${showBasics ? 'active' : ''}`}
            data-testid="always-on-hand-button"
            title="The jars always there: mark one when it is used up"
          >
            <Icon name="leaf" size={16} />
            <span>Spice rack</span>
            <span className="n">{basics.length}</span>
          </button>
          {TABS.filter(tab => tab.value === 'household').map(tab => (
            <button
              key={tab.value}
              type="button"
              id={`tab-${tab.value}`}
              role="tab"
              aria-selected={!showFoods && !showBasics && activeTab === tab.value}
              aria-controls={`panel-${tab.value}`}
              onClick={() => { setShowFoods(false); setShowBasics(false); setActiveTab(tab.value) }}
              className={`t ${!showFoods && !showBasics && activeTab === tab.value ? 'active' : ''}`}
            >
              <Icon name={tab.icon} size={16} />
              <span>{tab.label}</span>
              <span className="n">{counts[tab.value]}</span>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 flex-wrap no-print pb-2">
          {/* The household's own foods: not stock, so apart from the Pantry, Fridge and Freezer tabs */}
          <button
            type="button"
            onClick={() => { setShowBasics(false); setShowFoods(shown => !shown) }}
            aria-pressed={showFoods}
            className={`btn btn-sm ${showFoods ? 'btn-primary' : ''}`}
            data-testid="my-foods-button"
          >
            {showFoods ? '← Back to the stock' : `My foods (${myFoods.filter(food => food.kind !== 'menu' && food.kind !== 'ingredient').length})`}
          </button>
          <button
            type="button"
            onClick={() => { setShowQuickScan(false); setShowScanner(true) }}
            className="btn btn-sm"
            aria-label="Scan one barcode"
            title="Scan one barcode, then fill in the details"
          >
            <Icon name="barcode" size={14} /> Scan
          </button>
          <button
            type="button"
            onClick={() => { setShowScanner(false); setShowQuickScan(true) }}
            className="btn btn-sm"
            aria-label="Quick scan several items"
            title="Scan item after item — each one is added as you go"
          >
            <Icon name="barcode" size={14} /> Quick scan
          </button>
          <button type="button" onClick={() => setShowBulkAdd(true)} className="btn btn-sm">
            Bulk add
          </button>
          <Link to={`/inventory/check?where=${activeTab}`} className="btn btn-sm" data-testid="stock-check-link" title="Go through one place and say how much of each thing is there">
            Stock check
          </Link>
          <label className="btn btn-sm cursor-pointer" title="Take or pick a photo of a grocery receipt">
            Scan receipt
            <input
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              aria-label="Scan a receipt"
              onChange={e => {
                const files = Array.from(e.target.files ?? [])
                e.target.value = ''
                if (files.length > 0) { setReceiptFiles(files); setShowBulkAdd(true) }
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => setShowReadyMeals(true)}
            className="btn btn-sm"
            title="Find items you eat as is or just heat, so the planner can use them"
          >
            Find ready meals
          </button>
          <button
            type="button"
            onClick={() => { setEditItem(null); setScanResult(null); setShowAddModal(true) }}
            className="btn btn-primary btn-sm"
          >
            <Icon name="plus" size={14} /> Add item
          </button>
        </div>
      </div>

      {showFoods && <MyFoodsPanel />}
      {showBasics && (
        <div id="panel-spices" role="tabpanel" aria-labelledby="tab-spices">
          <SpiceRack stock={[...pantryItems, ...fridgeItems, ...freezerItems]} />
          <button type="button" className="btn btn-sm mt-4" onClick={() => setShowRackEdit(shown => !shown)} aria-expanded={showRackEdit} data-testid="spice-rack-edit">
            {showRackEdit ? 'Done changing the rack' : 'Change the rack: running low, take a jar off, add from the stock'}
          </button>
          {showRackEdit && <AlwaysOnHandPanel stock={[...pantryItems, ...fridgeItems, ...freezerItems]} />}
        </div>
      )}

      <div style={{ display: showFoods || showBasics ? 'none' : undefined }}>
      {/* Section heading: column header row (eyebrows) — desktop only */}
      <div
        className="hidden md:grid mt-4"
        style={{
          gridTemplateColumns: '2fr 1fr 1fr 120px',
          gap: 16,
          padding: '14px 4px 8px',
          borderBottom: '1px solid var(--rule-c)',
        }}
      >
        <span className="eyebrow">Item</span>
        <span className="eyebrow">Quantity</span>
        <span className="eyebrow">Location</span>
        <span className="eyebrow" style={{ textAlign: 'right' }}>Expires</span>
      </div>

      <input
        type="search"
        value={search}
        onChange={e => setSearch(e.target.value)}
        placeholder="Search everything you have, e.g. cheese"
        aria-label="Search inventory"
        className="w-full mt-3"
        style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '8px 10px', fontSize: 15, color: 'var(--ink)' }}
      />
      <div className="flex items-center gap-2 flex-wrap mt-2" data-testid="inventory-filters">
        {INVENTORY_FILTERS.map(option => (
          <button
            key={option.label}
            type="button"
            onClick={() => setFilter(filter === option.label ? null : option.label)}
            aria-pressed={filter === option.label}
            className="mono"
            style={{
              fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', padding: '6px 10px', cursor: 'pointer',
              border: '1px solid var(--rule-c)',
              background: filter === option.label ? 'var(--ink)' : 'transparent',
              color: filter === option.label ? 'var(--paper)' : 'var(--ink-dim)',
            }}
          >
            {option.label}
          </button>
        ))}
      </div>
      <label className="mono flex items-center gap-2 mt-2" style={{ fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-dim)' }}>
        Sort by
        <select
          value={sortBy}
          onChange={event => setSortBy(event.target.value as 'expiry' | 'name' | 'added')}
          aria-label="Sort the inventory"
          style={{ background: 'transparent', border: '1px solid var(--rule-c)', padding: '4px 6px', fontSize: 12, color: 'var(--ink)', textTransform: 'none', letterSpacing: 0 }}
        >
          <option value="expiry">Use-by date, soonest first</option>
          <option value="name">Name</option>
          <option value="added">Newest first</option>
        </select>
      </label>
      {(query || activeFilter) && (
        <p className="mono mt-2" style={{ fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ink-soft)' }} role="status">
          {shownItems?.length ?? 0} found in pantry, fridge and freezer
        </p>
      )}

      {/* TAB PANEL — list of items */}
      <div id={panelId} role="tabpanel" aria-labelledby={activeTabId} className="mt-2">
        {isPending ? (
          <div className="flex flex-col gap-2 mt-4">
            {[1, 2, 3].map(i => (
              <div key={i} className="h-16 bg-paper-2 animate-pulse" style={{ border: '1px solid var(--rule-soft)' }} />
            ))}
          </div>
        ) : shownItems && shownItems.length > 0 ? (
          <div className="flex flex-col">
            {shownItems.map((item) => (
              <div
                key={item.id}
                style={{
                  borderBottom: '1px dashed var(--rule-softer)',
                  padding: '8px 0',
                }}
              >
                {(query || activeFilter) && (
                  <span className="mono" style={{ fontSize: 9, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--ink-soft)' }}>
                    {TABS.find(t => t.value === item.storage_location)?.label}
                  </span>
                )}
                <InventoryItemRow
                  item={item}
                  onEdit={handleEdit}
                  onRemove={handleRemove}
                  onToggleUseUp={target => updateItem.mutate({ id: target.id, updates: { use_up: !target.use_up } })}
                  onToggleEatAsIs={target => updateItem.mutate({ id: target.id, updates: { eat_as_is: !target.eat_as_is } })}
                  alwaysOnHand={!!basicCovering(basics, item.food_name)}
                  onToggleAlwaysOnHand={target => {
                    const covering = basics.filter(basic => basic.on_hand && isBasicFor(basic.name, target.food_name))
                    if (covering.length > 0) covering.forEach(basic => setOnHand.mutate({ id: basic.id, onHand: false }))
                    else addBasics.mutate({ names: [target.food_name], existing: basics })
                  }}
                  onSplit={setSplitItem}
                  isRemoving={removeItem.isPending && removeItem.variables?.id === item.id}
                />
              </div>
            ))}
          </div>
        ) : query || activeFilter ? (
          <p className="serif-italic py-10 text-center" style={{ fontSize: 16, color: 'var(--ink-soft)' }}>
            {query ? `Nothing in the house matches "${search.trim()}"${activeFilter ? ` under ${activeFilter.label}` : ''}.` : `Nothing in the house under ${activeFilter!.label}.`}
          </p>
        ) : (
          <div className="py-16 text-center">
            <p className="serif-italic" style={{ fontSize: 18, color: 'var(--ink-soft)' }}>
              — nothing in your {TABS.find(t => t.value === activeTab)?.label.toLowerCase()} yet —
            </p>
            <p className="text-sm mt-2" style={{ color: 'var(--ink-dim)' }}>
              Fastest way to stock up: dictate or paste your whole list at once.
            </p>
            <div className="flex items-center justify-center gap-3 mt-4">
              <button type="button" onClick={() => setShowBulkAdd(true)} className="btn btn-primary btn-sm">
                Bulk add
              </button>
              <button
                type="button"
                onClick={() => { setEditItem(null); setScanResult(null); setShowAddModal(true) }}
                className="btn btn-sm"
              >
                Add one item
              </button>
            </div>
          </div>
        )}
      </div>
      </div>

      {/* Folio — desktop only */}
      <div className="hidden md:block">
        <Folio
          num="05"
          title="The Stock"
          tagline="Count what you keep. Keep what you'll use."
          pageOf="PAGE 5 OF 10"
        />
      </div>

      {splitItem && <SplitItemModal item={splitItem} onClose={() => setSplitItem(null)} />}

      <AddInventoryItemModal
        isOpen={showAddModal}
        onClose={handleModalClose}
        editItem={editItem}
        scanResult={scanResult}
        defaultLocation={activeTab}
      />

      <ReadyMealReviewModal isOpen={showReadyMeals} onClose={() => setShowReadyMeals(false)} />
      <BulkAddInventoryModal
        isOpen={showBulkAdd}
        onClose={() => { setShowBulkAdd(false); setReceiptFiles(null) }}
        initialReceiptFiles={receiptFiles}
      />

      <BarcodeScanner
        isOpen={showScanner}
        onClose={() => setShowScanner(false)}
        onBarcodeFound={handleBarcodeFound}
      />

      <QuickScanMode
        isOpen={showQuickScan}
        onClose={() => setShowQuickScan(false)}
      />
    </div>
  )
}
