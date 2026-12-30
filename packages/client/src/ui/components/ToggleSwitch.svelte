<script lang="ts">
  type LabelProps =
    { labelledBy: string; ariaLabel?: string } | { ariaLabel: string; labelledBy?: string };

  type Props = LabelProps & {
    checked?: boolean;
    id?: string;
    disabled?: boolean;
    class?: string;
    onchange?: (e: Event & { currentTarget: EventTarget & HTMLInputElement }) => void;
  };

  let {
    checked = $bindable(false),
    id,
    disabled = false,
    labelledBy,
    ariaLabel,
    class: className = '',
    onchange
  }: Props = $props();
</script>

<label class={['switch', className]}>
  <input
    {id}
    type="checkbox"
    bind:checked
    {disabled}
    aria-labelledby={labelledBy || undefined}
    aria-label={ariaLabel || undefined}
    {onchange}
  />
  <span class="slider" aria-hidden="true"></span>
</label>

<style>
  .switch {
    position: relative;
    display: inline-block;
    width: 44px;
    height: 24px;
    min-width: 44px;
    min-height: 24px;
    flex-shrink: 0;
  }

  .switch input {
    opacity: 0;
    width: 0;
    height: 0;
  }

  .slider {
    position: absolute;
    inset: 0;
    cursor: pointer;
    background-color: #1c293d;
    border-radius: 999px;
    transition: 0.2s;
  }

  .slider::before {
    position: absolute;
    content: '';
    height: 18px;
    width: 18px;
    left: 3px;
    bottom: 3px;
    background-color: #ffffff;
    border-radius: 50%;
    transition: 0.2s;
  }

  .switch input:checked + .slider {
    background-color: #00e5ff;
  }

  .switch input:checked + .slider::before {
    transform: translateX(20px);
    background-color: #050811;
  }
</style>
