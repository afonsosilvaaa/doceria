import { Component, inject } from '@angular/core';
import { CatMusicService } from '../../services/cat-music.service';

@Component({
  selector: 'app-music-button',
  templateUrl: './music-button.html',
  styleUrl: './music-button.css',
})
export class MusicButton {
  protected readonly music = inject(CatMusicService);

  protected toggle(): void {
    void this.music.toggleMute();
  }
}
