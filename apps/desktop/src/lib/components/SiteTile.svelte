<script lang="ts">
  /** A letter tile that stands in for a site's favicon. */
  export let title: string;
  export let size = 16;

  const COLORS = ['#8AB4F8', '#81C995', '#FDD663', '#F28B82', '#C58AF9', '#78D9EC', '#FCAD70'];

  $: letter = (title.trim()[0] ?? '?').toUpperCase();
  $: color = COLORS[[...title].reduce((sum, char) => sum + char.charCodeAt(0), 0) % COLORS.length];
</script>

<i style={`--tile:${color};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.75)}px`} class:large={size > 24} aria-hidden="true">{letter}</i>

<style>
  i { flex: 0 0 auto; display: grid; place-items: center; background: var(--tile); color: #202124; font-style: normal; font-weight: 600; line-height: 1; clip-path: polygon(0 2px,2px 2px,2px 0,calc(100% - 2px) 0,calc(100% - 2px) 2px,100% 2px,100% calc(100% - 2px),calc(100% - 2px) calc(100% - 2px),calc(100% - 2px) 100%,2px 100%,2px calc(100% - 2px),0 calc(100% - 2px)); }
  i.large { clip-path: var(--notch); }
</style>
