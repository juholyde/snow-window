<script setup lang="ts">
import { ref } from 'vue'
import AppIcon from './AppIcon.vue'

/** A "What we store" link that opens a short plain-language sheet. Self-contained so any screen can drop it in. */
const dialog = ref<HTMLDialogElement | null>(null)
</script>

<template>
  <button type="button" class="link-button" @click="dialog?.showModal()">What we store</button>
  <dialog ref="dialog" class="account notice" aria-labelledby="notice-title">
    <div class="account-head">
      <h2 id="notice-title">What we store</h2>
      <button type="button" class="ghost icon-only" aria-label="Close" @click="dialog?.close()"><AppIcon name="close" /></button>
    </div>
    <div class="notice-body">
      <h3>What</h3>
      <ul>
        <li>Your name, emoji, free days and home city.</li>
        <li>Your crews and who is in them.</li>
        <li>Trips, with each person's answer.</li>
        <li>Places to stay, cars and packing lists.</li>
        <li>After a trip: your star rating and one line, plus the crew's album link.</li>
        <li>Your email or Google sign-in, only if you save your account. Supabase Auth holds it.</li>
      </ul>
      <h3>Where</h3>
      <p>In a hosted Supabase database run by this app's owner. Only people in your crew can see your crew's data. There are no ads and no tracking.</p>
      <p>
        The weather comes from Open-Meteo. It gets the resort's coordinates, nothing about you.
      </p>
      <h3>Delete it</h3>
      <ul>
        <li><strong>Leave crew</strong> (in Your crews) removes you from that crew and deletes your answers, ratings, car seats and the trips you suggested in it. Your free days stay on your profile.</li>
        <li>The crew owner can remove you from the crew too.</li>
        <li>Your profile and sign-in can't be deleted in the app yet. Ask the crew owner to remove you, or the app's owner to delete the rest.</li>
      </ul>
    </div>
  </dialog>
</template>
